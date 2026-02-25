import type { UserId } from "@/modules/kernel/domain";
import type { ChatRepository } from "../ports/chat-repository";

export namespace DeleteChatHistory {
	export interface Params {
		userId: UserId;
	}
}

export interface DeleteChatHistoryDependencies {
	chatRepository: ChatRepository;
}

export function createDeleteChatHistory(
	dependencies: DeleteChatHistoryDependencies,
) {
	return function deleteChatHistory(
		params: DeleteChatHistory.Params,
	): Promise<{ deletedCount: number }> {
		return dependencies.chatRepository.deleteAllByUserId(params.userId);
	};
}
