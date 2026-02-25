import type { ChatId, UserId } from "@/modules/kernel/domain";
import type {
	ChatPaginationResult,
	ChatRepository,
} from "../ports/chat-repository";

export namespace ListChatHistory {
	export interface Params {
		userId: UserId;
		limit: number;
		startingAfter?: ChatId | null | undefined;
		endingBefore?: ChatId | null | undefined;
	}
}

export interface ListChatHistoryDependencies {
	chatRepository: ChatRepository;
}

export function createListChatHistory(
	dependencies: ListChatHistoryDependencies,
) {
	return function listChatHistory(
		params: ListChatHistory.Params,
	): Promise<ChatPaginationResult> {
		return dependencies.chatRepository.getByUserId({
			userId: params.userId,
			limit: params.limit,
			startingAfter: params.startingAfter ?? null,
			endingBefore: params.endingBefore ?? null,
		});
	};
}
