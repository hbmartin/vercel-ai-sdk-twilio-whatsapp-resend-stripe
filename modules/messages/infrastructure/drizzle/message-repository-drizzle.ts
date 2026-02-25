import { and, asc, count, desc, eq, gt, gte, sql } from "drizzle-orm";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { ChatId, MessageId } from "@/modules/kernel/domain";
import { createDatabaseError } from "@/modules/kernel/domain";
import { withDatabaseErrorDetails } from "@/modules/kernel/infrastructure/db/db-error-details";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db/index";
import {
	chat as chatTable,
	message as messageTable,
} from "@/modules/kernel/infrastructure/db/schema";
import type { DbLike } from "@/modules/kernel/infrastructure/db/types";
import { createDefaultClock } from "@/modules/kernel/infrastructure/default-ports";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type {
	GetByChatIdParams,
	GetFailedOutboundMessagesParams,
	GetUserMessageCountParams,
	GetUserMessageCountWithChatMessagesParams,
	MessageRepository,
	SaveMessagesParams,
	UpdateMessageAttachmentsParams,
	UpdateMessageMetadataParams,
	UpdateMessagePartsParams,
	UserMessageCountWithChatMessagesResult,
} from "../../application/ports/message-repository";
import {
	type Message,
	mapMessageRecord,
	mapMessageRecords,
} from "../../domain";

export interface MessageRepositoryDependencies {
	db?: DbLike;
	logger?: Logger;
	clock?: Clock;
}

export function createMessageRepository(
	dependencies: MessageRepositoryDependencies = {},
): MessageRepository {
	const db = dependencies.db ?? defaultDb;
	const logger = dependencies.logger ?? createLogger("messages.repository");
	const clock = dependencies.clock ?? createDefaultClock();

	return {
		async save(params: SaveMessagesParams): Promise<unknown> {
			try {
				return await db.insert(messageTable).values(
					params.messages.map((message) => ({
						id: message.id,
						chatId: message.chatId,
						role: message.role,
						source: message.source,
						parts: message.parts,
						attachments: message.attachments,
						metadata: message.metadata,
						createdAt: message.createdAt,
					})),
				);
			} catch (error) {
				logger.error({
					event: "messages.repository.save_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails(
						{ messageCount: params.messages.length },
						error,
					),
				});
				throw createDatabaseError("save messages", error, {
					messageCount: params.messages.length,
				});
			}
		},
		async getByChatId(params: GetByChatIdParams): Promise<Message[]> {
			try {
				const conditions = [eq(messageTable.chatId, params.chatId)];
				if (params.since) {
					conditions.push(gt(messageTable.createdAt, params.since));
				}
				const rows = await db
					.select()
					.from(messageTable)
					.where(and(...conditions))
					.orderBy(asc(messageTable.createdAt));
				return rows.map(mapMessageRecord);
			} catch (error) {
				logger.error({
					event: "messages.repository.get_by_chat_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails(
						{
							chatId: params.chatId,
							since: params.since ?? null,
						},
						error,
					),
				});
				throw createDatabaseError("get messages by chat id", error, {
					chatId: params.chatId,
					since: params.since ?? null,
				});
			}
		},
		async getById(id: MessageId): Promise<Message | null> {
			try {
				const rows = await db
					.select()
					.from(messageTable)
					.where(eq(messageTable.id, id))
					.limit(1);
				return rows[0] ? mapMessageRecord(rows[0]) : null;
			} catch (error) {
				logger.error({
					event: "messages.repository.get_by_id_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ messageId: id }, error),
				});
				throw createDatabaseError("get message by id", error, {
					messageId: id,
				});
			}
		},
		async updateMetadata(
			params: UpdateMessageMetadataParams,
		): Promise<unknown> {
			try {
				return await db
					.update(messageTable)
					.set({ metadata: params.metadata })
					.where(eq(messageTable.id, params.id));
			} catch (error) {
				logger.error({
					event: "messages.repository.update_metadata_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ messageId: params.id }, error),
				});
				throw createDatabaseError("update message metadata", error, {
					messageId: params.id,
				});
			}
		},
		async updateAttachments(
			params: UpdateMessageAttachmentsParams,
		): Promise<unknown> {
			try {
				return await db
					.update(messageTable)
					.set({ attachments: params.attachments })
					.where(eq(messageTable.id, params.id));
			} catch (error) {
				logger.error({
					event: "messages.repository.update_attachments_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ messageId: params.id }, error),
				});
				throw createDatabaseError("update message attachments", error, {
					messageId: params.id,
				});
			}
		},
		async appendParts(params: UpdateMessagePartsParams): Promise<unknown> {
			try {
				return await db
					.update(messageTable)
					.set({
						parts: sql`
              ${messageTable.parts} || ${JSON.stringify(params.parts)}::jsonb
            `,
					})
					.where(eq(messageTable.id, params.id));
			} catch (error) {
				logger.error({
					event: "messages.repository.update_parts_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ messageId: params.id }, error),
				});
				throw createDatabaseError("update message parts", error, {
					messageId: params.id,
				});
			}
		},
		async getUserMessageCount(
			params: GetUserMessageCountParams,
		): Promise<number> {
			try {
				const threshold = new Date(
					clock.now().getTime() - params.differenceInHours * 60 * 60 * 1000,
				);

				const [stats] = await db
					.select({ count: count(messageTable.id) })
					.from(messageTable)
					.innerJoin(chatTable, eq(messageTable.chatId, chatTable.id))
					.where(
						and(
							eq(chatTable.userId, params.userId),
							gte(messageTable.createdAt, threshold),
							eq(messageTable.role, "user"),
						),
					)
					.execute();

				return stats?.count ?? 0;
			} catch (error) {
				logger.error({
					event: "messages.repository.get_user_count_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ userId: params.userId }, error),
				});
				throw createDatabaseError("get message count by user id", error, {
					userId: params.userId,
				});
			}
		},
		async getUserMessageCountWithChatMessages(
			params: GetUserMessageCountWithChatMessagesParams,
		): Promise<UserMessageCountWithChatMessagesResult> {
			try {
				const threshold = new Date(
					clock.now().getTime() - params.differenceInHours * 60 * 60 * 1000,
				);

				const userMessageCount = sql<number>`
					(
						select count(${messageTable.id})
						from ${messageTable}
						inner join ${chatTable}
							on ${messageTable.chatId} = ${chatTable.id}
						where ${chatTable.userId} = ${params.userId}
							and ${messageTable.createdAt} >= ${threshold}
							and ${messageTable.role} = 'user'
					)
					`.mapWith(Number);

				const rows = await db
					.select({ message: messageTable, messageCount: userMessageCount })
					.from(chatTable)
					.leftJoin(messageTable, eq(messageTable.chatId, chatTable.id))
					.where(
						and(
							eq(chatTable.id, params.chatId),
							eq(chatTable.userId, params.userId),
						),
					)
					.orderBy(asc(messageTable.createdAt));

				const messages: Message[] = mapMessageRecords(
					rows.map((row) => row.message),
				);

				return {
					messageCount: rows[0]?.messageCount ?? 0,
					messages,
				};
			} catch (error) {
				logger.error({
					event: "messages.repository.get_user_count_with_messages_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails(
						{
							userId: params.userId,
							chatId: params.chatId,
						},
						error,
					),
				});
				throw createDatabaseError(
					"get user message count with chat messages",
					error,
					{ userId: params.userId, chatId: params.chatId },
				);
			}
		},
		async getFailedOutboundMessages(
			params: GetFailedOutboundMessagesParams,
		): Promise<Message[]> {
			try {
				const rows = await db
					.select()
					.from(messageTable)
					.where(
						and(
							eq(messageTable.role, "assistant"),
							eq(messageTable.source, params.source),
							sql`${messageTable.metadata}->>'direction' = 'outbound'`,
							sql`${messageTable.metadata}->>'sendStatus' = 'failed'`,
						),
					)
					.orderBy(desc(messageTable.createdAt))
					.limit(params.limit ?? 100);
				return rows.map(mapMessageRecord);
			} catch (error) {
				logger.error({
					event: "messages.repository.get_failed_outbound_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails(
						{ source: params.source, limit: params.limit },
						error,
					),
				});
				throw createDatabaseError("get failed outbound messages", error, {
					source: params.source,
					limit: params.limit,
				});
			}
		},
		async getLatestInboundWaIdByChatId(params: {
			chatId: ChatId;
		}): Promise<string | undefined> {
			try {
				const rows = await db
					.select({
						waId: sql<string | null>`${messageTable.metadata}->>'waId'`,
					})
					.from(messageTable)
					.where(
						and(
							eq(messageTable.chatId, params.chatId),
							sql`${messageTable.metadata}->>'direction' = 'inbound'`,
							sql`${messageTable.metadata}->>'waId' is not null`,
						),
					)
					.orderBy(desc(messageTable.createdAt))
					.limit(1);

				return rows[0]?.waId ?? undefined;
			} catch (error) {
				logger.error({
					event: "messages.repository.get_latest_inbound_wa_id_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ chatId: params.chatId }, error),
				});
				throw createDatabaseError(
					"get latest inbound wa id by chat id",
					error,
					{ chatId: params.chatId },
				);
			}
		},
	};
}
