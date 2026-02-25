import type { ChatRepository } from "@/modules/chats";
import type { ChatId, UserId } from "@/modules/kernel/domain";
import { createAppErrorFromCode } from "@/modules/kernel/domain";
import type { Message } from "@/modules/messages";
import { PERMISSION_KEYS } from "../../domain";
import type { createAssertPermission } from "./assert-permission";

export namespace GetAdminChatMessages {
	export interface Params {
		actorUserId: UserId;
		chatId: ChatId;
		since?: Date | undefined;
	}

	export interface Result {
		messages: Message[];
	}
}

export interface GetAdminChatMessagesDependencies {
	chatRepository: ChatRepository;
	assertPermission: ReturnType<typeof createAssertPermission>;
}

export function createGetAdminChatMessages(
	dependencies: GetAdminChatMessagesDependencies,
) {
	const { chatRepository, assertPermission } = dependencies;

	return async function getAdminChatMessages(
		params: GetAdminChatMessages.Params,
	): Promise<GetAdminChatMessages.Result> {
		await assertPermission({
			actorUserId: params.actorUserId,
			permissionKey: PERMISSION_KEYS.MESSAGES_READ,
		});

		const result = await chatRepository.getByIdWithMessages({
			chatId: params.chatId,
			since: params.since,
		});
		if (!result) {
			throw createAppErrorFromCode("not_found:chat");
		}

		return { messages: result.messages };
	};
}
