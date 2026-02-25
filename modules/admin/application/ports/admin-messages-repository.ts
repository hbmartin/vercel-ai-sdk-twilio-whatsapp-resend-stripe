import type { Chat } from "@/modules/chats";
import type {
	ChatId,
	MessageSourceLabel,
	UserId,
} from "@/modules/kernel/domain";
import type { Message } from "@/modules/messages";
import type { User } from "@/modules/users";
import type { WhatsAppWaId } from "@/modules/whatsapp";

export interface UserWithChatStats {
	user: User;
	lastMessageAt: Date;
	lastMessageText: string | null;
	lastMessageChatId: ChatId;
	lastMessageSource: MessageSourceLabel | undefined;
}

export interface ListUsersWithChatsParams {
	page: number;
	limit: number;
}

export interface ListUsersWithChatsResult {
	users: UserWithChatStats[];
}

export interface UserChatSummary {
	chatId: ChatId;
	title: string;
	createdAt: Date;
	messageCount: number;
	lastMessageAt: Date | null;
}

export interface GetUserChatsParams {
	userId: UserId;
	page: number;
	limit: number;
}

export interface GetUserChatsResult {
	chats: UserChatSummary[];
	total: number;
	user: User | undefined;
}

export interface GetUserChatMessagesParams {
	chatId: ChatId;
	targetUserId: UserId;
}

export type GetUserChatMessagesResult =
	| {
			outcome: "ok";
			chat: Chat;
			messages: Message[];
			user: User;
	  }
	| { outcome: "chat_not_found" }
	| { outcome: "forbidden" };

export type GetChatUserWithLatestInboundWaIdResult =
	| { outcome: "ok"; user: User; waId?: WhatsAppWaId | undefined }
	| { outcome: "chat_not_found" };

export interface AdminMessagesRepository {
	listUsersWithChats: (
		params: ListUsersWithChatsParams,
	) => Promise<ListUsersWithChatsResult>;
	getUserChats: (params: GetUserChatsParams) => Promise<GetUserChatsResult>;
	getUserChatMessages: (
		params: GetUserChatMessagesParams,
	) => Promise<GetUserChatMessagesResult>;
	getChatOwner: (chatId: ChatId) => Promise<User | null>;
	getChatUserWithLatestInboundWaId: (
		chatId: ChatId,
	) => Promise<GetChatUserWithLatestInboundWaIdResult>;
}
