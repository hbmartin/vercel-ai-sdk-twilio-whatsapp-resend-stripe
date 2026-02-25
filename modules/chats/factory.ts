import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { MessageRepository } from "@/modules/messages";
import type { ChatRepository } from "./application/ports/chat-repository";
import {
	createDeleteChatHistory,
	type DeleteChatHistoryDependencies,
} from "./application/use-cases/delete-chat-history";
import {
	createListChatHistory,
	type ListChatHistoryDependencies,
} from "./application/use-cases/list-chat-history";
import {
	createSaveChatMessages,
	type SaveChatMessagesDependencies,
} from "./application/use-cases/save-chat-messages";

export interface ChatUseCases {
	saveChatMessages: ReturnType<typeof createSaveChatMessages>;
	listChatHistory: ReturnType<typeof createListChatHistory>;
	deleteChatHistory: ReturnType<typeof createDeleteChatHistory>;
}

export function createChatUseCases(dependencies: {
	chatRepository: ChatRepository;
	messageRepository: MessageRepository;
	clock: Clock;
}): ChatUseCases {
	const { chatRepository, messageRepository, clock } = dependencies;

	const saveChatMessagesDependencies: SaveChatMessagesDependencies = {
		messageRepository,
		clock,
	};

	const listChatHistoryDependencies: ListChatHistoryDependencies = {
		chatRepository,
	};

	const deleteChatHistoryDependencies: DeleteChatHistoryDependencies = {
		chatRepository,
	};

	return {
		saveChatMessages: createSaveChatMessages(saveChatMessagesDependencies),
		listChatHistory: createListChatHistory(listChatHistoryDependencies),
		deleteChatHistory: createDeleteChatHistory(deleteChatHistoryDependencies),
	};
}
