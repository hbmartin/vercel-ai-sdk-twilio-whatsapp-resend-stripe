import type { ChatId, UserId } from "@/modules/kernel/domain";
import type { Message } from "@/modules/messages/domain";

export interface ChatSummary {
	userId: UserId;
}

export interface ChatWithMessages {
	chat: ChatSummary;
	messages: Message[];
}

export interface GetChatWithMessagesParams {
	chatId: ChatId;
	since?: Date | undefined;
}

export interface ChatRepository {
	getByIdWithMessages: (
		params: GetChatWithMessagesParams,
	) => Promise<ChatWithMessages | null>;
}
