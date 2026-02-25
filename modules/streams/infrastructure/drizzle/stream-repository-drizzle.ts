import { asc, eq } from "drizzle-orm";
import type { ChatId } from "@/modules/kernel/domain";
import { createDatabaseError } from "@/modules/kernel/domain";
import { withDatabaseErrorDetails } from "@/modules/kernel/infrastructure/db/db-error-details";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db/index";
import { stream as streamTable } from "@/modules/kernel/infrastructure/db/schema";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type {
	CreateStreamParams,
	StreamRepository,
} from "../../application/ports/stream-repository";

export interface StreamRepositoryDependencies {
	db?: typeof defaultDb;
	logger?: Logger;
}

export function createStreamRepository(
	dependencies: StreamRepositoryDependencies = {},
): StreamRepository {
	const db = dependencies.db ?? defaultDb;
	const logger = dependencies.logger ?? createLogger("streams.repository");

	return {
		async create(params: CreateStreamParams): Promise<unknown> {
			try {
				return await db.insert(streamTable).values({
					id: params.streamId,
					chatId: params.chatId,
					createdAt: new Date(),
				});
			} catch (error) {
				logger.error({
					event: "streams.repository.create_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails(
						{ streamId: params.streamId, chatId: params.chatId },
						error,
					),
				});
				throw createDatabaseError("create stream id", error, {
					streamId: params.streamId,
					chatId: params.chatId,
				});
			}
		},
		async getIdsByChatId(chatId: ChatId): Promise<string[]> {
			try {
				const rows = await db
					.select({ id: streamTable.id })
					.from(streamTable)
					.where(eq(streamTable.chatId, chatId))
					.orderBy(asc(streamTable.createdAt))
					.execute();
				return rows.map((row) => row.id);
			} catch (error) {
				logger.error({
					event: "streams.repository.get_by_chat_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ chatId }, error),
				});
				throw createDatabaseError("get stream ids by chat id", error, {
					chatId,
				});
			}
		},
	};
}
