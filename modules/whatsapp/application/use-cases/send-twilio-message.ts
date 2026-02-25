import type { NormalizedEmail } from "@/modules/kernel";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import type {
	ChatId,
	E164PhoneNumber,
	MessageSid,
	UserId,
} from "@/modules/kernel/domain";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type {
	Message,
	MessageRepository,
	MessageSourceValue,
} from "@/modules/messages";
import type { WhatsAppNumber, WhatsAppWaId } from "../../domain";
import type {
	SendWhatsAppMessageResult,
	WhatsAppMessenger,
} from "../ports/whatsapp-messenger";
import { createOutboundMessage } from "./whatsapp-webhook";

export namespace SendTwilioMessage {
	export interface Params {
		chatId: ChatId;
		messageText: string;
		toNumber: E164PhoneNumber | WhatsAppNumber;
		fromNumber?: E164PhoneNumber | WhatsAppNumber;
		source: MessageSourceValue;
		authorId?: UserId;
		authorEmail?: NormalizedEmail;
		waId?: WhatsAppWaId | undefined;
	}

	export interface Dependencies {
		messageRepository: MessageRepository;
		messenger: WhatsAppMessenger;
		clock: Clock;
		idGenerator: IdGenerator;
		logger?: Logger | undefined;
	}

	export type Result =
		| { success: true; message: Message; messageSid: MessageSid }
		| { success: false; message: Message; error: string };
}

function buildSentMetadata(params: {
	currentMetadata: Record<string, unknown>;
	messageSid: MessageSid;
	sentAt: string;
}): Record<string, unknown> {
	return {
		...params.currentMetadata,
		sendStatus: "sent",
		messageSid: params.messageSid,
		sendError: null,
		sentAt: params.sentAt,
	};
}

function buildFailedMetadata(params: {
	currentMetadata: Record<string, unknown>;
	error: string;
}): Record<string, unknown> {
	return {
		...params.currentMetadata,
		sendStatus: "failed",
		messageSid: null,
		sendError: params.error,
		sentAt: null,
	};
}

type SendAttempt =
	| { outcome: "sent"; result: SendWhatsAppMessageResult }
	| { outcome: "failed"; errorMessage: string };

async function attemptSendMessage(params: {
	messenger: WhatsAppMessenger;
	messageText: string;
	toNumber: E164PhoneNumber | WhatsAppNumber;
	fromNumber?: E164PhoneNumber | WhatsAppNumber;
	logger: Logger;
	logDetails: {
		chatId: ChatId;
		messageId: string;
		toNumber: E164PhoneNumber | WhatsAppNumber;
		fromNumber?: E164PhoneNumber | WhatsAppNumber;
	};
}): Promise<SendAttempt> {
	try {
		const result = await params.messenger.sendMessageWithRetry({
			to: params.toNumber,
			from: params.fromNumber,
			response: params.messageText,
		});
		return { outcome: "sent", result };
	} catch (error) {
		const errorMessage = error instanceof Error ? error.message : String(error);
		// TODO: Queue failed outbound messages for retry/delivery tracking.
		params.logger.error({
			event: "whatsapp.send_message_failed",
			error: errorMessage,
			exception: error instanceof Error ? error : undefined,
			details: params.logDetails,
		});
		return { outcome: "failed", errorMessage };
	}
}

export async function sendTwilioMessage(
	params: SendTwilioMessage.Params,
	dependencies: SendTwilioMessage.Dependencies,
): Promise<SendTwilioMessage.Result> {
	const logger =
		dependencies.logger ?? createLogger("whatsapp.send_twilio_message");
	const { message, metadata } = createOutboundMessage({
		chatId: params.chatId,
		messageText: params.messageText,
		toNumber: params.toNumber,
		source: params.source,
		idGenerator: dependencies.idGenerator,
		clock: dependencies.clock,
		...(params.fromNumber ? { fromNumber: params.fromNumber } : {}),
		...(params.authorId ? { authorId: params.authorId } : {}),
		...(params.authorEmail ? { authorEmail: params.authorEmail } : {}),
		...(params.waId ? { waId: params.waId } : {}),
	});

	await dependencies.messageRepository.save({ messages: [message] });

	const sendAttempt = await attemptSendMessage({
		messenger: dependencies.messenger,
		messageText: params.messageText,
		toNumber: params.toNumber,
		...(params.fromNumber && { fromNumber: params.fromNumber }),
		logger,
		logDetails: {
			chatId: params.chatId,
			messageId: message.id,
			toNumber: params.toNumber,
			...(params.fromNumber && { fromNumber: params.fromNumber }),
		},
	});

	if (sendAttempt.outcome === "sent") {
		const sentMetadata = buildSentMetadata({
			currentMetadata: metadata,
			messageSid: sendAttempt.result.sid,
			sentAt: dependencies.clock.now().toISOString(),
		});

		await dependencies.messageRepository.updateMetadata({
			id: message.id,
			metadata: sentMetadata,
		});

		return {
			success: true,
			message: { ...message, metadata: sentMetadata },
			messageSid: sendAttempt.result.sid,
		};
	}

	const failedMetadata = buildFailedMetadata({
		currentMetadata: metadata,
		error: sendAttempt.errorMessage,
	});

	await dependencies.messageRepository.updateMetadata({
		id: message.id,
		metadata: failedMetadata,
	});

	return {
		success: false,
		message: { ...message, metadata: failedMetadata },
		error: sendAttempt.errorMessage,
	};
}
