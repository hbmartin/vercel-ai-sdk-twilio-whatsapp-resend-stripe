import type { Chat } from "@/modules/chats";
import type { NormalizedEmail } from "@/modules/kernel";
import type { ChatId, E164PhoneNumber, UserId } from "@/modules/kernel/domain";
import { createAppErrorFromCode } from "@/modules/kernel/domain";
import type { Message } from "@/modules/messages";
import { PERMISSION_KEYS } from "../../domain";
import type { AdminMessagesRepository } from "../ports/admin-messages-repository";
import type { createAssertPermission } from "./assert-permission";

export namespace GetUserChatMessages {
	export interface Params {
		actorUserId: UserId;
		targetUserId: UserId;
		chatId: ChatId;
	}

	export interface Result {
		chat: Chat;
		messages: Message[];
		user: { email: NormalizedEmail; phone: E164PhoneNumber };
	}
}

export interface GetUserChatMessagesDependencies {
	messagesRepository: AdminMessagesRepository;
	assertPermission: ReturnType<typeof createAssertPermission>;
}

export function createGetUserChatMessages(
	dependencies: GetUserChatMessagesDependencies,
) {
	const { messagesRepository, assertPermission } = dependencies;

	return async function getUserChatMessages(
		params: GetUserChatMessages.Params,
	): Promise<GetUserChatMessages.Result> {
		await assertPermission({
			actorUserId: params.actorUserId,
			permissionKey: PERMISSION_KEYS.MESSAGES_READ,
			scope: { scopeType: "global" },
		});

		const result = await messagesRepository.getUserChatMessages({
			chatId: params.chatId,
			targetUserId: params.targetUserId,
		});

		if (result.outcome === "chat_not_found") {
			throw createAppErrorFromCode("not_found:chat");
		}

		if (result.outcome === "forbidden") {
			throw createAppErrorFromCode("forbidden:chat", {
				message: "Chat does not belong to the specified user",
			});
		}

		return {
			chat: result.chat,
			messages: result.messages,
			user: { email: result.user.email, phone: result.user.phone },
		};
	};
}
