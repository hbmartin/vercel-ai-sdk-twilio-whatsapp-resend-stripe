import type { ChatId, UserId } from "@/modules/kernel/domain";
import { createAppErrorFromCode } from "@/modules/kernel/domain";
import type { Message } from "@/modules/messages/domain";
import type { ChatRepository } from "../ports/chat-repository";

export namespace GetChatMessages {
	export interface Params {
		chatId: ChatId;
		userId: UserId;
		since?: Date | undefined;
	}

	export interface Result {
		messages: Message[];
	}

	export type AuthorizationCheck = (params: {
		userId: UserId;
		chatId: ChatId;
	}) => Promise<boolean>;
}

export interface GetChatMessagesDependencies {
	chatRepository: ChatRepository;
	checkNonOwnerAuthorization?: GetChatMessages.AuthorizationCheck | undefined;
}

export function createGetChatMessages(
	dependencies: GetChatMessagesDependencies,
) {
	const { chatRepository, checkNonOwnerAuthorization } = dependencies;

	return async function getChatMessages(
		params: GetChatMessages.Params,
	): Promise<GetChatMessages.Result> {
		const result = await chatRepository.getByIdWithMessages({
			chatId: params.chatId,
			since: params.since,
		});

		if (!result) {
			throw createAppErrorFromCode("not_found:chat");
		}

		const isOwner = result.chat.userId === params.userId;
		if (!isOwner) {
			const hasAlternateAuth =
				checkNonOwnerAuthorization &&
				(await checkNonOwnerAuthorization({
					userId: params.userId,
					chatId: params.chatId,
				}));

			if (!hasAlternateAuth) {
				throw createAppErrorFromCode("forbidden:chat");
			}
		}

		return { messages: result.messages };
	};
}
