import { and, desc, eq } from "drizzle-orm";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db";
import { eventViewLog, user } from "@/modules/kernel/infrastructure/db/schema";
import type { DbLike } from "@/modules/kernel/infrastructure/db/types";
import type { Logger } from "@/modules/kernel/observability";
import { createLogger } from "@/modules/kernel/observability";
import type {
	EventViewLogRepository,
	ListViewsByEventParams,
	LogViewEntry,
} from "../../application/ports/event-view-log-repository";
import type { EventViewRecord } from "../../domain";
import { mapEventRecordBase } from "./event-record-mapper";

export interface EventViewLogRepositoryDependencies {
	db?: DbLike;
	logger?: Logger;
}

export function createEventViewLogRepository(
	dependencies: EventViewLogRepositoryDependencies = {},
): EventViewLogRepository {
	const db = dependencies.db ?? defaultDb;
	const logger =
		dependencies.logger ?? createLogger("events.view-log-repository");

	return {
		async logViews(entries: LogViewEntry[]): Promise<void> {
			if (entries.length === 0) {
				return;
			}

			await db.insert(eventViewLog).values(
				entries.map((entry) => ({
					userId: entry.userId,
					eventExternalSource: entry.eventExternalSource,
					eventExternalRef: entry.eventExternalRef,
				})),
			);

			logger.info({
				event: "events.view_log.recorded",
				details: { count: entries.length },
			});
		},

		async listByEvent(
			params: ListViewsByEventParams,
		): Promise<EventViewRecord[]> {
			const rows = await db
				.select({
					id: eventViewLog.id,
					userId: eventViewLog.userId,
					userName: user.name,
					eventExternalSource: eventViewLog.eventExternalSource,
					eventExternalRef: eventViewLog.eventExternalRef,
					viewedAt: eventViewLog.viewedAt,
				})
				.from(eventViewLog)
				.innerJoin(user, eq(eventViewLog.userId, user.id))
				.where(
					and(
						eq(eventViewLog.eventExternalSource, params.eventExternalSource),
						eq(eventViewLog.eventExternalRef, params.eventExternalRef),
					),
				)
				.orderBy(desc(eventViewLog.viewedAt));

			return rows.map((row) => ({
				...mapEventRecordBase(row),
				viewedAt: row.viewedAt,
			}));
		},
	};
}
