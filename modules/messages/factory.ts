import type { ChatRepository } from "./application/ports/chat-repository";
import {
	createGetChatMessages,
	type GetChatMessages,
} from "./application/use-cases/get-chat-messages";

export interface MessageUseCases {
	getChatMessages: ReturnType<typeof createGetChatMessages>;
}

export function createMessageUseCases(dependencies: {
	chatRepository: ChatRepository;
	checkNonOwnerAuthorization?: GetChatMessages.AuthorizationCheck | undefined;
}): MessageUseCases {
	const { chatRepository } = dependencies;

	return {
		getChatMessages: createGetChatMessages({
			chatRepository,
			checkNonOwnerAuthorization: dependencies.checkNonOwnerAuthorization,
		}),
	};
}
