import type { ChatId, MessageId, MessageSid } from "@/modules/kernel/domain";
import { convertDbMessagesToModelMessages } from "@/modules/messages";
import type { User } from "@/modules/users";
import {
	type InboundMessage,
	InboundUserNotFoundError,
	toE164PhoneNumber,
	type WhatsAppWaId,
} from "../../../domain";
import type { InboundMessageInterceptor } from "../../ports/inbound-message-interceptor";
import type { WhatsAppCorrelationIds } from "../../ports/whatsapp-logger";
import { saveInboundToMessageAndGetHistory } from "./build-chat-state";
import { markMessageFailed, markMessageSent } from "./mark-message-status";
import { createOutboundMessage } from "./message-factories";
import { notifyUnregisteredUser } from "./notify-unregistered-user";
import { trySendWhatsAppMessageWithRetry } from "./send-message-with-retry";
import type {
	GenerateAndSendDependencies,
	HandleWhatsAppWebhookDependencies,
	UserAndSaveDependencies,
} from "./types";
import { trySendTypingIndicator } from "./typing-indicator";
import { saveOutboundWebhookLog } from "./webhook-logging";

type ChatState = Awaited<ReturnType<typeof saveInboundToMessageAndGetHistory>>;

interface FetchUserParams {
	dependencies: UserAndSaveDependencies;
	inboundMessage: InboundMessage;
	correlation: WhatsAppCorrelationIds;
}

async function fetchUserOrThrow(params: FetchUserParams): Promise<User> {
	const { dependencies, inboundMessage, correlation } = params;

	const user = await dependencies.getUserByPhone({
		phone: toE164PhoneNumber(inboundMessage.fromNumber),
	});

	if (user) {
		return user;
	}

	const normalizedFrom = toE164PhoneNumber(inboundMessage.fromNumber);
	dependencies.logger.log("warn", {
		event: "whatsapp.processing.user_not_found",
		direction: "inbound",
		...correlation,
		details: {
			from: inboundMessage.fromNumber,
			normalizedFrom,
			to: inboundMessage.toNumber,
		},
	});

	await notifyUnregisteredUser({
		messenger: dependencies.messenger,
		webhookLogRepository: dependencies.webhookLogRepository,
		to: inboundMessage.fromNumber,
		from: inboundMessage.toNumber,
		correlation,
		logger: dependencies.logger,
	});

	throw new InboundUserNotFoundError({
		normalizedFrom,
		rawFrom: inboundMessage.fromNumber,
	});
}

interface GenerateAndSendParams {
	dependencies: GenerateAndSendDependencies;
	payload: InboundMessage;
	chatState: ChatState;
	user: User;
	correlation: WhatsAppCorrelationIds & { chatId: ChatId };
}

async function generateAndSendAiResponse(
	params: GenerateAndSendParams,
): Promise<void> {
	const { dependencies, payload, chatState, correlation } = params;

	const typingIndicatorPromise = trySendTypingIndicator({
		messenger: dependencies.messenger,
		messageSid: payload.messageSid,
		logger: dependencies.logger,
		webhookLogRepository: dependencies.webhookLogRepository,
	});

	typingIndicatorPromise.catch((error) => {
		const errorMessage = error instanceof Error ? error.message : String(error);

		dependencies.logger.log("error", {
			event: "whatsapp.typing.background_failed",
			direction: "outbound",
			error: errorMessage,
			details: { messageSid: payload.messageSid },
		});
	});

	const history = convertDbMessagesToModelMessages([
		...chatState.existingMessages,
		chatState.databaseMessage,
	]);

	dependencies.logger.log("info", {
		event: "whatsapp.processing.history_mapped",
		chatId: chatState.chatId,
		details: { count: history.length },
	});

	const aiResponse = await dependencies.aiResponder.generateResponse({
		chatId: chatState.chatId,
		inboundMessageId: chatState.databaseMessage.id,
		history,
		payload,
		user: params.user,
	});

	const outboundRecord = createOutboundMessage({
		chatId: chatState.chatId,
		messageText: aiResponse,
		toNumber: payload.fromNumber,
		fromNumber: payload.toNumber,
		idGenerator: dependencies.idGenerator,
		clock: dependencies.clock,
	});

	await dependencies.messageRepository.save({
		messages: [outboundRecord.message],
	});

	const sendResult = await trySendWhatsAppMessageWithRetry({
		messenger: dependencies.messenger,
		to: payload.fromNumber,
		from: payload.toNumber,
		response: aiResponse,
		correlation,
		logger: dependencies.logger,
		webhookLogRepository: dependencies.webhookLogRepository,
	});

	await updateMessageStatus({
		dependencies,
		messageId: outboundRecord.message.id,
		metadata: outboundRecord.metadata,
		sendResult,
	});

	await saveOutboundWebhookLog({
		webhookLogRepository: dependencies.webhookLogRepository,
		requestUrl: undefined,
		fromNumber: payload.toNumber,
		toNumber: payload.fromNumber,
		response: aiResponse,
		messageSid: sendResult?.sid,
		status: sendResult ? "sent" : "not_sent",
	});
}

interface UpdateMessageStatusParams {
	dependencies: GenerateAndSendDependencies;
	messageId: MessageId;
	metadata: Record<string, unknown>;
	sendResult: { sid: MessageSid } | null;
}

async function updateMessageStatus(
	params: UpdateMessageStatusParams,
): Promise<void> {
	const { dependencies, messageId, metadata, sendResult } = params;

	if (sendResult) {
		await markMessageSent({
			messageRepository: dependencies.messageRepository,
			messageId,
			currentMetadata: metadata,
			messageSid: sendResult.sid,
			clock: dependencies.clock,
		});
	} else {
		await markMessageFailed({
			messageRepository: dependencies.messageRepository,
			messageId,
			currentMetadata: metadata,
			error: "Failed to send WhatsApp message after retries",
		});
	}
}

interface CorrelationIds {
	messageSid: MessageSid;
	waId: WhatsAppWaId | undefined;
	chatId: ChatId;
}

async function checkUserThenSaveMessageAndReturnHistory(
	dependencies: UserAndSaveDependencies,
	inboundMessage: InboundMessage,
	step: "started" | "transcript",
): Promise<{
	correlationWithChat: CorrelationIds;
	chatState: ChatState;
	user: User;
}> {
	const correlation = {
		messageSid: inboundMessage.messageSid,
		waId: inboundMessage.waId,
	};
	dependencies.logger.log("info", {
		event: `whatsapp.processing.${step}`,
		direction: "inbound",
		...correlation,
		fromNumber: inboundMessage.fromNumber,
		toNumber: inboundMessage.toNumber,
	});

	const user = await fetchUserOrThrow({
		dependencies,
		inboundMessage,
		correlation,
	});

	const chatState = await saveInboundToMessageAndGetHistory({
		transactionRunner: dependencies.transactionRunner,
		inboundMessage,
		userId: user.id,
		idGenerator: dependencies.idGenerator,
		clock: dependencies.clock,
		logger: dependencies.logger,
	});
	inboundMessage.dbMessageId = chatState.databaseMessage.id;

	const correlationWithChat = { ...correlation, chatId: chatState.chatId };

	return { correlationWithChat, chatState, user };
}

async function generateAndSendIfNotOverrideOrEmptyBody(
	dependencies: GenerateAndSendDependencies,
	inboundMessage: InboundMessage,
	chatState: ChatState,
	user: User,
	correlationWithChat: CorrelationIds,
) {
	const adminOverride = await dependencies.getAdminOverrideForChat({
		chatId: chatState.chatId,
	});

	if (adminOverride) {
		dependencies.logger.log("info", {
			event: "whatsapp.processing.admin_override_active",
			direction: "inbound",
			...correlationWithChat,
			details: {
				adminId: adminOverride.adminId,
				adminEmail: adminOverride.adminEmail,
			},
		});
		return chatState.chatId;
	}

	const bodyText = inboundMessage.body?.trim() ?? "";
	if (bodyText.length === 0) {
		dependencies.logger.log("info", {
			event: "whatsapp.processing.empty_body_skipped",
			direction: "inbound",
			...correlationWithChat,
			details: {
				numMedia: inboundMessage.numMedia,
				attachments: inboundMessage.attachments.length,
			},
		});
		return chatState.chatId;
	}

	await generateAndSendAiResponse({
		dependencies,
		payload: inboundMessage,
		chatState,
		user,
		correlation: correlationWithChat,
	});
	return chatState.chatId;
}

export async function receiveTranscriptMessageAndRespond(
	dependencies: UserAndSaveDependencies & GenerateAndSendDependencies,
	inboundMessage: InboundMessage,
): Promise<void> {
	const { correlationWithChat, chatState, user } =
		await checkUserThenSaveMessageAndReturnHistory(
			dependencies,
			inboundMessage,
			"transcript",
		);
	await generateAndSendIfNotOverrideOrEmptyBody(
		dependencies,
		inboundMessage,
		chatState,
		user,
		correlationWithChat,
	);
}

interface TryInterceptParams {
	interceptor: InboundMessageInterceptor | undefined;
	user: User;
	inboundMessage: InboundMessage;
	dependencies: Pick<
		HandleWhatsAppWebhookDependencies,
		"messenger" | "logger" | "webhookLogRepository"
	>;
	correlation: CorrelationIds;
}

async function tryInterceptButtonPayload(
	params: TryInterceptParams,
): Promise<boolean> {
	const { interceptor, user, inboundMessage, dependencies, correlation } =
		params;
	if (!interceptor) {
		return false;
	}

	const bodyText = inboundMessage.body?.trim() ?? "";
	if (bodyText.length === 0) {
		return false;
	}

	const result = await interceptor.tryIntercept({
		userId: user.id,
		messageBody: bodyText,
	});

	if (!result.intercepted) {
		return false;
	}

	dependencies.logger.log("info", {
		event: "whatsapp.processing.button_intercepted",
		direction: "inbound",
		...correlation,
		details: { userId: user.id, body: bodyText },
	});

	if (result.responseText) {
		await trySendWhatsAppMessageWithRetry({
			messenger: dependencies.messenger,
			to: inboundMessage.fromNumber,
			from: inboundMessage.toNumber,
			response: result.responseText,
			correlation,
			logger: dependencies.logger,
			webhookLogRepository: dependencies.webhookLogRepository,
		});
	}

	return true;
}

export function createReceiveTwilioAndRespond(
	dependencies: HandleWhatsAppWebhookDependencies,
) {
	return async function receiveTwilioAndRespond(
		inboundMessage: InboundMessage,
	): Promise<ChatId> {
		const { correlationWithChat, chatState, user } =
			await checkUserThenSaveMessageAndReturnHistory(
				dependencies,
				inboundMessage,
				"started",
			);

		if (inboundMessage.attachments.length > 0) {
			dependencies
				.triggerMediaMigration({
					messageId: chatState.databaseMessage.id,
					inboundMessage,
				})
				.catch((error) => {
					dependencies.logger.log("error", {
						event: "whatsapp.media.migration_trigger_failed",
						error: error instanceof Error ? error.message : String(error),
					});
				});
		}

		const intercepted = await tryInterceptButtonPayload({
			interceptor: dependencies.inboundMessageInterceptor,
			user,
			inboundMessage,
			dependencies,
			correlation: correlationWithChat,
		});
		if (intercepted) {
			return chatState.chatId;
		}

		await generateAndSendIfNotOverrideOrEmptyBody(
			dependencies,
			inboundMessage,
			chatState,
			user,
			correlationWithChat,
		);

		return chatState.chatId;
	};
}
