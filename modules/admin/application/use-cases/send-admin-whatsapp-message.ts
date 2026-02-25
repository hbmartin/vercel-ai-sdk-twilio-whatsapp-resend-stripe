import type { NormalizedEmail } from "@/modules/kernel";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import type { ChatId, MessageSid, UserId } from "@/modules/kernel/domain";
import { createAppErrorFromCode } from "@/modules/kernel/domain";
import type { Message, MessageRepository } from "@/modules/messages";
import { MESSAGE_SOURCE_VALUES } from "@/modules/messages";
import type { User } from "@/modules/users";
import type { TwilioConfig, WhatsAppMessenger } from "@/modules/whatsapp";
import {
	maybeAsWhatsAppWaId,
	sendTwilioMessage,
	toWhatsAppNumber,
} from "@/modules/whatsapp";
import { PERMISSION_KEYS } from "../../domain";
import type { AdminMessagesRepository } from "../ports/admin-messages-repository";
import type { createAssertPermission } from "./assert-permission";
import type { createGetAdminOverrideStatus } from "./get-admin-override-status";

export namespace SendAdminWhatsAppMessage {
	export interface Params {
		actorUserId: UserId;
		actorEmail: NormalizedEmail;
		chatId: ChatId;
		messageText: string;
	}

	export interface Result {
		success: boolean;
		message: Message;
		messageSid?: MessageSid;
		error?: string;
	}
}

export interface SendAdminWhatsAppMessageDependencies {
	messagesRepository: AdminMessagesRepository;
	messageRepository: MessageRepository;
	getAdminOverrideStatus: ReturnType<typeof createGetAdminOverrideStatus>;
	assertPermission: ReturnType<typeof createAssertPermission>;
	messenger: WhatsAppMessenger;
	twilioConfig: Pick<TwilioConfig, "whatsappFrom">;
	clock: Clock;
	idGenerator: IdGenerator;
}

export function createSendAdminWhatsAppMessage(
	dependencies: SendAdminWhatsAppMessageDependencies,
) {
	const {
		messagesRepository,
		messageRepository,
		getAdminOverrideStatus,
		assertPermission,
		messenger,
		twilioConfig,
		clock,
		idGenerator,
	} = dependencies;

	const requireActiveOverride = async (
		chatId: ChatId,
		actorUserId: UserId,
	): Promise<void> => {
		const overrideStatus = await getAdminOverrideStatus({
			chatId,
			actorUserId,
		});

		if (!overrideStatus || overrideStatus.adminId !== actorUserId) {
			throw createAppErrorFromCode("forbidden:chat", {
				message: "No active override for this chat",
			});
		}
	};

	const requireChatUser = async (
		chatId: ChatId,
	): Promise<{ user: User; waId?: string | undefined }> => {
		const result =
			await messagesRepository.getChatUserWithLatestInboundWaId(chatId);
		if (result.outcome === "chat_not_found") {
			throw createAppErrorFromCode("not_found:chat");
		}

		if (!result.user.phone) {
			throw createAppErrorFromCode("bad_request:chat", {
				message: "User has no phone number",
			});
		}

		return { user: result.user, waId: result.waId };
	};

	return async function sendAdminWhatsAppMessage(
		params: SendAdminWhatsAppMessage.Params,
	): Promise<SendAdminWhatsAppMessage.Result> {
		await assertPermission({
			actorUserId: params.actorUserId,
			permissionKey: PERMISSION_KEYS.MESSAGES_WRITE,
		});

		await requireActiveOverride(params.chatId, params.actorUserId);
		const { user, waId } = await requireChatUser(params.chatId);

		return sendTwilioMessage(
			{
				chatId: params.chatId,
				messageText: params.messageText,
				toNumber: toWhatsAppNumber(user.phone),
				fromNumber: twilioConfig.whatsappFrom,
				source: MESSAGE_SOURCE_VALUES.admin,
				authorId: params.actorUserId,
				authorEmail: params.actorEmail,
				waId: maybeAsWhatsAppWaId(waId),
			},
			{
				messageRepository,
				messenger,
				clock,
				idGenerator,
			},
		);
	};
}
