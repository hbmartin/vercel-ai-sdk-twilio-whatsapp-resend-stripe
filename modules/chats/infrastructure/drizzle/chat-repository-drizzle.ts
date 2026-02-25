import { and, asc, desc, eq, gt, gte, lt, type SQL } from "drizzle-orm";
import type { ChatId, UserId } from "@/modules/kernel/domain";
import { AppError, createDatabaseError } from "@/modules/kernel/domain";
import {
	buildDatabaseErrorLogFields,
	withDatabaseErrorDetails,
} from "@/modules/kernel/infrastructure/db/db-error-details";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db/index";
import {
	chat as chatTable,
	message as messageTable,
} from "@/modules/kernel/infrastructure/db/schema";
import type { DbLike } from "@/modules/kernel/infrastructure/db/types";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import { mapMessageRecords } from "@/modules/messages";
import type {
	ChatPaginationParams,
	ChatPaginationResult,
	ChatRepository,
	ChatWithMessages,
	CreateChatInput,
	GetChatWithMessagesParams,
	SaveOrGetExistingResult,
} from "../../application/ports/chat-repository";
import {
	type Chat,
	ChatCursorNotFoundError,
	ChatExistingChatMissingError,
	ChatInsertFailedError,
} from "../../domain";
import { mapChatRow } from "./chat-row-mapper";

export interface ChatRepositoryDependencies {
	db?: DbLike;
	logger?: Logger;
}

interface ChatMessageRow {
	chat: typeof chatTable.$inferSelect;
	message: typeof messageTable.$inferSelect | null;
}

function buildChatWithMessages(
	rows: ChatMessageRow[],
): ChatWithMessages | null {
	const [firstRow] = rows;
	if (!firstRow) {
		return null;
	}

	const chat = mapChatRow(firstRow.chat);
	const messages = mapMessageRecords(rows.map((row) => row.message));

	return { chat, messages };
}

async function getCursorChat(db: DbLike, cursorId: ChatId): Promise<Chat> {
	const [selectedChat] = await db
		.select()
		.from(chatTable)
		.where(eq(chatTable.id, cursorId))
		.limit(1);

	if (!selectedChat) {
		throw new ChatCursorNotFoundError(cursorId);
	}

	return mapChatRow(selectedChat);
}

function toChatInsertValues(input: CreateChatInput) {
	return {
		id: input.id,
		createdAt: input.createdAt,
		userId: input.userId,
		title: input.title,
		messageSid: input.messageSid ?? null,
		lastContext: null,
	};
}

function buildChatErrorContext(input: CreateChatInput) {
	return {
		chatId: input.id,
		userId: input.userId,
		messageSid: input.messageSid ?? undefined,
	};
}

async function insertChatIfNotExists(
	db: DbLike,
	input: CreateChatInput,
): Promise<Chat | null> {
	const [inserted] = await db
		.insert(chatTable)
		.values(toChatInsertValues(input))
		.onConflictDoNothing({ target: chatTable.userId })
		.returning();

	return inserted ? mapChatRow(inserted) : null;
}

async function fetchChatByUserId(
	db: DbLike,
	userId: UserId,
): Promise<Chat | null> {
	const [existing] = await db
		.select()
		.from(chatTable)
		.where(eq(chatTable.userId, userId))
		.limit(1);

	return existing ? mapChatRow(existing) : null;
}

async function fetchExistingChatOrThrow(
	db: DbLike,
	input: CreateChatInput,
): Promise<Chat> {
	const existing = await fetchChatByUserId(db, input.userId);
	if (!existing) {
		throw new ChatExistingChatMissingError({
			userId: input.userId,
			chatId: input.id,
		});
	}
	return existing;
}

function throwSaveOrGetExistingError(params: {
	error: unknown;
	input: CreateChatInput;
	logger: Logger;
}): never {
	params.logger.error(
		buildDatabaseErrorLogFields({
			event: "chats.repository.save_or_get_existing_failed",
			error: params.error,
			context: buildChatErrorContext(params.input),
		}),
	);
	if (params.error instanceof AppError) {
		throw params.error;
	}
	throw createDatabaseError("save or get existing chat", params.error, {
		...buildChatErrorContext(params.input),
	});
}

function throwGetByUserIdError(params: {
	error: unknown;
	userId: UserId;
	logger: Logger;
}): never {
	params.logger.error(
		buildDatabaseErrorLogFields({
			event: "chats.repository.get_by_user_failed",
			error: params.error,
			context: { userId: params.userId },
		}),
	);
	if (params.error instanceof AppError) {
		throw params.error;
	}
	throw createDatabaseError("get chats by user id", params.error, {
		userId: params.userId,
	});
}

async function fetchPaginatedChats(
	db: DbLike,
	params: ChatPaginationParams,
	limit: number,
): Promise<Chat[]> {
	const query = (whereCondition?: SQL<unknown>) =>
		db
			.select()
			.from(chatTable)
			.where(
				whereCondition
					? and(whereCondition, eq(chatTable.userId, params.userId))
					: eq(chatTable.userId, params.userId),
			)
			.limit(limit);

	if (params.startingAfter) {
		const cursorChat = await getCursorChat(db, params.startingAfter);
		const rows = await query(
			lt(chatTable.createdAt, cursorChat.createdAt),
		).orderBy(desc(chatTable.createdAt));
		return rows.map(mapChatRow);
	}

	if (params.endingBefore) {
		const cursorChat = await getCursorChat(db, params.endingBefore);
		const rows = await query(
			gt(chatTable.createdAt, cursorChat.createdAt),
		).orderBy(desc(chatTable.createdAt));
		return rows.map(mapChatRow);
	}

	const rows = await query().orderBy(desc(chatTable.createdAt));
	return rows.map(mapChatRow);
}

export function createChatRepository(
	dependencies: ChatRepositoryDependencies = {},
): ChatRepository {
	const db = dependencies.db ?? defaultDb;
	const logger = dependencies.logger ?? createLogger("chats.repository");

	return {
		async save(input: CreateChatInput): Promise<Chat> {
			const errorContext = buildChatErrorContext(input);

			try {
				const [saved] = await db
					.insert(chatTable)
					.values(toChatInsertValues(input))
					.returning();
				if (!saved) {
					throw new ChatInsertFailedError({
						chatId: input.id,
						userId: input.userId,
						messageSid: input.messageSid ?? undefined,
					});
				}
				return mapChatRow(saved);
			} catch (error) {
				logger.error(
					buildDatabaseErrorLogFields({
						event: "chats.repository.save_failed",
						error,
						context: errorContext,
					}),
				);
				if (error instanceof AppError) {
					throw error;
				}
				throw createDatabaseError("save chat", error, errorContext);
			}
		},
		async saveOrGetExisting(
			input: CreateChatInput,
		): Promise<SaveOrGetExistingResult> {
			try {
				const inserted = await insertChatIfNotExists(db, input);
				if (inserted) {
					return { chat: inserted, status: "created" };
				}
				const existing = await fetchExistingChatOrThrow(db, input);
				return { chat: existing, status: "existing" };
			} catch (error) {
				throwSaveOrGetExistingError({ error, input, logger });
			}
		},
		async deleteById(id: ChatId): Promise<Chat | null> {
			try {
				const [deleted] = await db
					.delete(chatTable)
					.where(eq(chatTable.id, id))
					.returning();
				return deleted ? mapChatRow(deleted) : null;
			} catch (error) {
				logger.error({
					event: "chats.repository.delete_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ chatId: id }, error),
				});
				throw createDatabaseError("delete chat by id", error, { chatId: id });
			}
		},
		async deleteAllByUserId(userId: UserId): Promise<{ deletedCount: number }> {
			try {
				const deleted = await db
					.delete(chatTable)
					.where(eq(chatTable.userId, userId))
					.returning();
				return { deletedCount: deleted.length };
			} catch (error) {
				logger.error({
					event: "chats.repository.delete_all_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ userId }, error),
				});
				throw createDatabaseError("delete chats by user id", error, { userId });
			}
		},
		async getByUserId(
			params: ChatPaginationParams,
		): Promise<ChatPaginationResult> {
			try {
				const extendedLimit = params.limit + 1;
				const selectedChats = await fetchPaginatedChats(
					db,
					params,
					extendedLimit,
				);
				const hasMore = selectedChats.length > params.limit;
				const filteredChats = hasMore
					? selectedChats.slice(0, params.limit)
					: selectedChats;

				return {
					chats: filteredChats,
					hasMore,
				};
			} catch (error) {
				throwGetByUserIdError({ error, userId: params.userId, logger });
			}
		},
		async getById(id: ChatId): Promise<Chat | null> {
			try {
				const [row] = await db
					.select()
					.from(chatTable)
					.where(eq(chatTable.id, id));
				return row ? mapChatRow(row) : null;
			} catch (error) {
				logger.error({
					event: "chats.repository.get_by_id_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ chatId: id }, error),
				});
				throw createDatabaseError("get chat by id", error, { chatId: id });
			}
		},
		async getByIdWithMessages(
			params: GetChatWithMessagesParams,
		): Promise<ChatWithMessages | null> {
			try {
				const messageJoinCondition = params.since
					? and(
							eq(messageTable.chatId, chatTable.id),
							gte(messageTable.createdAt, params.since),
						)
					: eq(messageTable.chatId, chatTable.id);

				const rows = await db
					.select({ chat: chatTable, message: messageTable })
					.from(chatTable)
					.leftJoin(messageTable, messageJoinCondition)
					.where(eq(chatTable.id, params.chatId))
					.orderBy(asc(messageTable.createdAt));

				return buildChatWithMessages(rows);
			} catch (error) {
				logger.error({
					event: "chats.repository.get_by_id_with_messages_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ chatId: params.chatId }, error),
				});
				throw createDatabaseError("get chat by id with messages", error, {
					chatId: params.chatId,
				});
			}
		},
		async getLatestForUser(userId: UserId): Promise<Chat | null> {
			try {
				const [row] = await db
					.select()
					.from(chatTable)
					.where(eq(chatTable.userId, userId))
					.orderBy(desc(chatTable.createdAt))
					.limit(1);

				return row ? mapChatRow(row) : null;
			} catch (error) {
				logger.error({
					event: "chats.repository.get_latest_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ userId }, error),
				});
				throw createDatabaseError("get latest chat for user", error, {
					userId,
				});
			}
		},
		async getLatestChatWithMessages(
			userId: UserId,
		): Promise<ChatWithMessages | null> {
			try {
				const latestChat = db
					.$with("latest_chat")
					.as(
						db
							.select()
							.from(chatTable)
							.where(eq(chatTable.userId, userId))
							.orderBy(desc(chatTable.createdAt))
							.limit(1),
					);

				const rows = await db
					.with(latestChat)
					.select({ chat: chatTable, message: messageTable })
					.from(chatTable)
					.innerJoin(latestChat, eq(chatTable.id, latestChat.id))
					.leftJoin(messageTable, eq(messageTable.chatId, chatTable.id))
					.orderBy(asc(messageTable.createdAt));

				return buildChatWithMessages(rows);
			} catch (error) {
				logger.error({
					event: "chats.repository.get_latest_with_messages_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ userId }, error),
				});
				throw createDatabaseError("get latest chat with messages", error, {
					userId,
				});
			}
		},
	};
}
