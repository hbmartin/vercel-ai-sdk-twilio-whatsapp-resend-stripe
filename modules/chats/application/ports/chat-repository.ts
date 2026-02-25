import type { ChatId, UserId } from "@/modules/kernel/domain";
import type { Message } from "@/modules/messages";
import type { Chat } from "../../domain";

/**
 * Input for creating a new chat. Derives from Chat to ensure all required
 * fields are explicitly provided - if Chat gains new required fields,
 * the compiler will enforce updates here.
 *
 * `lastContext` is omitted as it defaults to null for new chats.
 */
export type CreateChatInput = Omit<Chat, "lastContext">;

export interface ChatPaginationParams {
	userId: UserId;
	limit: number;
	startingAfter: ChatId | null;
	endingBefore: ChatId | null;
}

export interface ChatPaginationResult {
	chats: Chat[];
	hasMore: boolean;
}

export interface ChatWithMessages {
	chat: Chat;
	messages: Message[];
}

export interface GetChatWithMessagesParams {
	chatId: ChatId;
	since?: Date | undefined;
}

export type SaveOrGetExistingResult =
	| { chat: Chat; status: "created" }
	| { chat: Chat; status: "existing" };

export interface ChatRepository {
	save: (input: CreateChatInput) => Promise<Chat>;
	/**
	 * Idempotent save that returns the existing chat if one exists for the user.
	 * Uses UPSERT semantics to handle concurrent webhook race conditions.
	 */
	saveOrGetExisting: (
		input: CreateChatInput,
	) => Promise<SaveOrGetExistingResult>;
	deleteById: (id: ChatId) => Promise<Chat | null>;
	deleteAllByUserId: (userId: UserId) => Promise<{ deletedCount: number }>;
	getByUserId: (params: ChatPaginationParams) => Promise<ChatPaginationResult>;
	getById: (id: ChatId) => Promise<Chat | null>;
	getByIdWithMessages: (
		params: GetChatWithMessagesParams,
	) => Promise<ChatWithMessages | null>;
	getLatestForUser: (userId: UserId) => Promise<Chat | null>;
	getLatestChatWithMessages: (
		userId: UserId,
	) => Promise<ChatWithMessages | null>;
}
