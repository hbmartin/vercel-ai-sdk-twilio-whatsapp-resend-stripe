import { asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { createChatFromRecord } from "@/modules/chats";
import {
	asChatId,
	asUserId,
	type ChatId,
	createDatabaseError,
} from "@/modules/kernel/domain";
import { withDatabaseErrorDetails } from "@/modules/kernel/infrastructure/db/db-error-details";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db/index";
import { queryRowsSchema } from "@/modules/kernel/infrastructure/db/query-rows";
import {
	chat as chatTable,
	message as messageTable,
	user as userTable,
} from "@/modules/kernel/infrastructure/db/schema";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import {
	asMessageSourceValue,
	mapMessageRecords,
	messageSourceToLabel,
} from "@/modules/messages";
import type { User } from "@/modules/users";
import { maybeAsWhatsAppWaId } from "@/modules/whatsapp";
import type {
	AdminMessagesRepository,
	GetChatUserWithLatestInboundWaIdResult,
	GetUserChatMessagesParams,
	GetUserChatMessagesResult,
	GetUserChatsParams,
	GetUserChatsResult,
	ListUsersWithChatsParams,
	ListUsersWithChatsResult,
	UserChatSummary,
	UserWithChatStats,
} from "../../application/ports/admin-messages-repository";
import {
	adminUserIdentitySchema,
	adminUserRowSchema,
	adminUserSelection,
	parseAdminUserRow,
} from "./admin-user-record";

const userWithLastMessageRowSchema = adminUserRowSchema.extend({
	lastMessageAt: z.coerce.date(),
	lastMessageText: z.string().nullish(),
	lastMessageChatId: z.string(),
	lastMessageSource: z.coerce.number(),
});

const userChatsRowSchema = adminUserIdentitySchema.extend({
	userId: z.string(),
	chatId: z.string().nullable(),
	title: z.string().nullable(),
	createdAt: z.coerce.date().nullable(),
	messageCount: z.coerce.number().nullable(),
	lastMessageAt: z.coerce.date().nullable(),
	total: z.coerce.number(),
});

const chatUserWithWaIdSchema = adminUserRowSchema.extend({
	waId: z.string().nullish(),
});

export interface AdminMessagesRepositoryDependencies {
	db?: typeof defaultDb;
	logger?: Logger;
}

export function createAdminMessagesRepository(
	dependencies: AdminMessagesRepositoryDependencies = {},
): AdminMessagesRepository {
	const db = dependencies.db ?? defaultDb;
	const logger =
		dependencies.logger ?? createLogger("admin.messages.repository");

	return {
		async listUsersWithChats(
			params: ListUsersWithChatsParams,
		): Promise<ListUsersWithChatsResult> {
			const { page, limit } = params;
			const offset = (page - 1) * limit;

			try {
				// Get users with their latest message using DISTINCT ON
				// INNER JOIN filters to only users who have at least one message
				const queryResult = await db.execute(sql`
					SELECT
						u."id",
						u."name",
						u."email",
						u."phone",
						u."kind",
						u."status",
						u."external_source" AS "externalSource",
						u."external_ref" AS "externalRef",
						u."last_external_verification_at" AS "lastExternalVerificationAt",
						lm."lastMessageAt",
						lm."lastMessageText",
						lm."lastMessageChatId",
						lm."lastMessageSource"
					FROM "User" u
					INNER JOIN (
						SELECT DISTINCT ON (c."userId")
							c."userId",
							m."chatId" AS "lastMessageChatId",
							m."parts"->0->>'text' AS "lastMessageText",
							m."createdAt" AS "lastMessageAt",
							m."source" AS "lastMessageSource"
						FROM "Message" m
						INNER JOIN "Chat" c ON m."chatId" = c."id"
						ORDER BY c."userId", m."createdAt" DESC
					) lm ON u."id" = lm."userId"
					ORDER BY lm."lastMessageAt" DESC
					LIMIT ${limit}
					OFFSET ${offset}
				`);

				const usersResult = queryRowsSchema(userWithLastMessageRowSchema).parse(
					queryResult,
				);
				const users: UserWithChatStats[] = usersResult.map((parsed) => {
					const user = parseAdminUserRow(parsed);
					return {
						user,
						lastMessageAt: parsed.lastMessageAt,
						lastMessageText: parsed.lastMessageText ?? null,
						lastMessageChatId: asChatId(parsed.lastMessageChatId),
						lastMessageSource: messageSourceToLabel(
							asMessageSourceValue(parsed.lastMessageSource),
						),
					};
				});

				return { users };
			} catch (error) {
				logger.error({
					event: "admin.messages.repository.list_users_with_chats_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ page, limit }, error),
				});
				throw createDatabaseError("list users with chats", error, {
					page,
					limit,
				});
			}
		},

		async getUserChats(
			params: GetUserChatsParams,
		): Promise<GetUserChatsResult> {
			const { userId, page, limit } = params;
			const offset = (page - 1) * limit;

			try {
				const queryResult = await db.execute(sql`
					WITH target_user AS (
					SELECT
						u."id",
						u."name",
						u."email",
						u."phone",
						u."kind",
						u."status",
						u."external_source",
						u."external_ref",
						u."last_external_verification_at"
						FROM "User" u
						WHERE u."id" = ${userId}
					),
					message_stats AS (
						SELECT
							m."chatId" AS "chatId",
							COUNT(m."id") AS "messageCount",
							MAX(m."createdAt") AS "lastMessageAt"
						FROM "Message" m
						GROUP BY m."chatId"
					),
					paged_chats AS (
						SELECT
							c."id",
							c."userId",
							c."title",
							c."createdAt",
							ms."messageCount",
							ms."lastMessageAt"
						FROM "Chat" c
						LEFT JOIN message_stats ms ON ms."chatId" = c."id"
						WHERE c."userId" = ${userId}
						ORDER BY ms."lastMessageAt" DESC NULLS LAST
						LIMIT ${limit}
						OFFSET ${offset}
					),
					chat_total AS (
						SELECT COUNT(*) AS "total"
						FROM "Chat"
						WHERE "userId" = ${userId}
					)
					SELECT
						tu."id" AS "userId",
						tu."name",
						tu."email",
						tu."phone",
						tu."kind",
						tu."status",
						tu."external_source" AS "externalSource",
						tu."external_ref" AS "externalRef",
						tu."last_external_verification_at" AS "lastExternalVerificationAt",
						pc."id" AS "chatId",
						pc."title",
						pc."createdAt",
						pc."messageCount",
						pc."lastMessageAt",
						ct."total"
					FROM target_user tu
					LEFT JOIN paged_chats pc ON pc."userId" = tu."id"
					LEFT JOIN chat_total ct ON true
				`);

				const parsedRows =
					queryRowsSchema(userChatsRowSchema).parse(queryResult);

				const firstRow = parsedRows[0];
				if (!firstRow) {
					return { chats: [], total: 0, user: undefined };
				}

				const user: User = parseAdminUserRow({
					...firstRow,
					id: asUserId(firstRow.userId),
				});

				const chats: UserChatSummary[] = parsedRows.flatMap((row) => {
					if (!(row.chatId && row.title && row.createdAt)) {
						return [];
					}
					return [
						{
							chatId: asChatId(row.chatId),
							title: row.title,
							createdAt: row.createdAt,
							messageCount: row.messageCount ?? 0,
							lastMessageAt: row.lastMessageAt,
						},
					];
				});

				return {
					chats,
					total: firstRow.total ?? 0,
					user,
				};
			} catch (error) {
				logger.error({
					event: "admin.messages.repository.get_user_chats_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ userId, page, limit }, error),
				});
				throw createDatabaseError("get user chats", error, {
					userId,
					page,
					limit,
				});
			}
		},

		async getUserChatMessages(
			params: GetUserChatMessagesParams,
		): Promise<GetUserChatMessagesResult> {
			try {
				const rows = await db
					.select({
						chat: chatTable,
						user: adminUserSelection,
						message: messageTable,
					})
					.from(chatTable)
					.innerJoin(userTable, eq(chatTable.userId, userTable.id))
					.leftJoin(messageTable, eq(messageTable.chatId, chatTable.id))
					.where(eq(chatTable.id, params.chatId))
					.orderBy(asc(messageTable.createdAt));

				const firstRow = rows[0];
				if (!firstRow) {
					return { outcome: "chat_not_found" };
				}

				const chat = createChatFromRecord(firstRow.chat);
				if (chat.userId !== params.targetUserId) {
					return { outcome: "forbidden" };
				}

				const parsedUserRow = adminUserRowSchema.parse(firstRow.user);
				const user = parseAdminUserRow(parsedUserRow);
				const messages = mapMessageRecords(rows.map((row) => row.message));

				return {
					outcome: "ok",
					chat,
					messages,
					user,
				};
			} catch (error) {
				logger.error({
					event: "admin.messages.repository.get_user_chat_messages_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails(
						{ chatId: params.chatId, userId: params.targetUserId },
						error,
					),
				});
				throw createDatabaseError("get user chat messages", error, {
					chatId: params.chatId,
					userId: params.targetUserId,
				});
			}
		},

		async getChatUserWithLatestInboundWaId(
			chatId: ChatId,
		): Promise<GetChatUserWithLatestInboundWaIdResult> {
			try {
				const rows = await db
					.select({
						...adminUserSelection,
						waId: sql<string | null>`(
							SELECT ${messageTable.metadata}->>'waId'
							FROM ${messageTable}
							WHERE ${messageTable.chatId} = ${chatTable.id}
								AND ${messageTable.metadata}->>'direction' = 'inbound'
								AND ${messageTable.metadata}->>'waId' is not null
							ORDER BY ${messageTable.createdAt} DESC
							LIMIT 1
						)`,
					})
					.from(chatTable)
					.innerJoin(userTable, eq(chatTable.userId, userTable.id))
					.where(eq(chatTable.id, chatId))
					.limit(1);

				if (!rows[0]) {
					return { outcome: "chat_not_found" };
				}

				const row = chatUserWithWaIdSchema.parse(rows[0]);

				const user = parseAdminUserRow(row);

				return {
					outcome: "ok",
					user,
					waId: maybeAsWhatsAppWaId(row.waId),
				};
			} catch (error) {
				logger.error({
					event: "admin.messages.repository.get_chat_user_wa_id_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ chatId }, error),
				});
				throw createDatabaseError("get chat user and latest wa id", error, {
					chatId,
				});
			}
		},

		async getChatOwner(chatId: ChatId): Promise<User | null> {
			try {
				const result = await db
					.select({
						...adminUserSelection,
						id: chatTable.userId,
					})
					.from(chatTable)
					.innerJoin(userTable, eq(chatTable.userId, userTable.id))
					.where(eq(chatTable.id, chatId))
					.limit(1);

				if (!result[0]) {
					return null;
				}

				const parsedRow = adminUserRowSchema.parse(result[0]);
				return parseAdminUserRow(parsedRow);
			} catch (error) {
				logger.error({
					event: "admin.messages.repository.get_chat_owner_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ chatId }, error),
				});
				throw createDatabaseError("get chat owner", error, { chatId });
			}
		},
	};
}
