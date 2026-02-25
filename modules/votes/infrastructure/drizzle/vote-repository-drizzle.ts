import { sql } from "drizzle-orm";
import { z } from "zod";
import {
	asChatId,
	asUserId,
	createDatabaseError,
} from "@/modules/kernel/domain";
import { withDatabaseErrorDetails } from "@/modules/kernel/infrastructure/db/db-error-details";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db/index";
import { queryRowsSchema } from "@/modules/kernel/infrastructure/db/query-rows";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type {
	ListVotesForChatUserParams,
	ListVotesForChatUserResult,
	RecordVoteParams,
	RecordVoteResult,
	VoteRepository,
} from "../../application/ports/vote-repository";

export interface VoteRepositoryDependencies {
	db?: typeof defaultDb;
	logger?: Logger;
}

interface RecordVoteStats {
	chatExists: number;
	voteWritten: number;
}

function resolveRecordVoteOutcome(
	result: RecordVoteStats | undefined,
): RecordVoteResult {
	if (!result || result.chatExists === 0) {
		return { outcome: "chat_not_found" };
	}

	if (result.voteWritten === 0) {
		return { outcome: "forbidden" };
	}

	return { outcome: "recorded" };
}

interface VoteRow {
	chatExists: number;
	chatUserId: string | null;
	voteChatId: string | null;
	voteMessageId: string | null;
	voteIsUpvoted: boolean | null;
}

function resolveVoteListOutcome(
	rows: VoteRow[],
	userId: string,
): ListVotesForChatUserResult {
	const firstRow = rows[0];
	if (!firstRow || firstRow.chatExists === 0) {
		return { outcome: "chat_not_found" };
	}

	const ownerId = firstRow.chatUserId;
	if (!ownerId || asUserId(ownerId) !== userId) {
		return { outcome: "forbidden" };
	}

	const votes = rows.flatMap((row) => {
		if (!(row.voteChatId && row.voteMessageId)) {
			return [];
		}
		return [
			{
				chatId: asChatId(row.voteChatId),
				messageId: row.voteMessageId,
				isUpvoted: row.voteIsUpvoted ?? false,
			},
		];
	});

	return { outcome: "ok", votes };
}

export function createVoteRepository(
	dependencies: VoteRepositoryDependencies = {},
): VoteRepository {
	const db = dependencies.db ?? defaultDb;
	const logger = dependencies.logger ?? createLogger("votes.repository");

	return {
		async recordVoteForChatUser(
			params: RecordVoteParams,
		): Promise<RecordVoteResult> {
			const isUpvoted = params.type === "up";

			try {
				const queryResult = await db.execute(sql`
					WITH chat_row AS (
						SELECT "userId"
						FROM "Chat"
						WHERE "id" = ${params.chatId}
					),
					upserted AS (
						INSERT INTO "Vote" ("chatId", "messageId", "isUpvoted")
						SELECT ${params.chatId}, ${params.messageId}, ${isUpvoted}
						FROM chat_row
						WHERE "userId" = ${params.userId}
						ON CONFLICT ("chatId", "messageId")
						DO UPDATE SET "isUpvoted" = EXCLUDED."isUpvoted"
						RETURNING 1 AS "written"
					)
					SELECT
						(SELECT COUNT(*) FROM chat_row) AS "chatExists",
						(SELECT COUNT(*) FROM upserted) AS "voteWritten"
				`);

				const [result] = queryRowsSchema(
					z.object({
						chatExists: z.coerce.number(),
						voteWritten: z.coerce.number(),
					}),
				).parse(queryResult);
				return resolveRecordVoteOutcome(result);
			} catch (error) {
				logger.error({
					event: "votes.repository.vote_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails(
						{
							chatId: params.chatId,
							messageId: params.messageId,
							userId: params.userId,
						},
						error,
					),
				});
				throw createDatabaseError("vote message", error, {
					chatId: params.chatId,
					messageId: params.messageId,
					userId: params.userId,
				});
			}
		},
		async listVotesForChatUser(
			params: ListVotesForChatUserParams,
		): Promise<ListVotesForChatUserResult> {
			try {
				const queryResult = await db.execute(sql`
					WITH chat_row AS (
						SELECT "userId"
						FROM "Chat"
						WHERE "id" = ${params.chatId}
					),
					votes AS (
						SELECT "chatId", "messageId", "isUpvoted"
						FROM "Vote"
						WHERE "chatId" = ${params.chatId}
					)
					SELECT
						(SELECT COUNT(*) FROM chat_row) AS "chatExists",
						(SELECT "userId" FROM chat_row) AS "chatUserId",
						v."chatId" AS "voteChatId",
						v."messageId" AS "voteMessageId",
						v."isUpvoted" AS "voteIsUpvoted"
					FROM votes v
					UNION ALL
					SELECT
						(SELECT COUNT(*) FROM chat_row) AS "chatExists",
						(SELECT "userId" FROM chat_row) AS "chatUserId",
						NULL::uuid AS "voteChatId",
						NULL::uuid AS "voteMessageId",
						NULL::boolean AS "voteIsUpvoted"
					WHERE NOT EXISTS (SELECT 1 FROM votes)
				`);

				const parsedRows = queryRowsSchema(
					z.object({
						chatExists: z.coerce.number(),
						chatUserId: z.string().nullable(),
						voteChatId: z.string().nullable(),
						voteMessageId: z.string().nullable(),
						voteIsUpvoted: z.boolean().nullable(),
					}),
				).parse(queryResult);
				return resolveVoteListOutcome(parsedRows, params.userId);
			} catch (error) {
				logger.error({
					event: "votes.repository.get_by_chat_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails(
						{ chatId: params.chatId, userId: params.userId },
						error,
					),
				});
				throw createDatabaseError("get votes by chat id", error, {
					chatId: params.chatId,
					userId: params.userId,
				});
			}
		},
	};
}
