import { and, count, eq } from "drizzle-orm";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db";
import { eventRsvp, user } from "@/modules/kernel/infrastructure/db/schema";
import type { DbLike } from "@/modules/kernel/infrastructure/db/types";
import type { Logger } from "@/modules/kernel/observability";
import { createLogger } from "@/modules/kernel/observability";
import type {
	EventRsvpRepository,
	ListRsvpsByEventParams,
	RecordRsvpParams,
} from "../../application/ports/event-rsvp-repository";
import type { EventRsvpRecord } from "../../domain";
import { mapEventRecordBase } from "./event-record-mapper";

export interface EventRsvpRepositoryDependencies {
	db?: DbLike;
	logger?: Logger;
}

export function createEventRsvpRepository(
	dependencies: EventRsvpRepositoryDependencies = {},
): EventRsvpRepository {
	const db = dependencies.db ?? defaultDb;
	const logger = dependencies.logger ?? createLogger("events.rsvp-repository");

	return {
		async recordRsvp(params: RecordRsvpParams): Promise<void> {
			const [createdRsvp] = await db
				.insert(eventRsvp)
				.values({
					userId: params.userId,
					eventExternalSource: params.eventExternalSource,
					eventExternalRef: params.eventExternalRef,
				})
				.onConflictDoNothing({
					target: [
						eventRsvp.userId,
						eventRsvp.eventExternalSource,
						eventRsvp.eventExternalRef,
					],
				})
				.returning({ id: eventRsvp.id });

			logger.info({
				event: createdRsvp ? "events.rsvp.recorded" : "events.rsvp.duplicate",
				details: {
					userId: params.userId,
					eventExternalSource: params.eventExternalSource,
					eventExternalRef: params.eventExternalRef,
				},
			});
		},

		async countByEvent(): Promise<Map<string, number>> {
			const rows = await db
				.select({
					eventExternalSource: eventRsvp.eventExternalSource,
					eventExternalRef: eventRsvp.eventExternalRef,
					count: count(eventRsvp.id),
				})
				.from(eventRsvp)
				.groupBy(eventRsvp.eventExternalSource, eventRsvp.eventExternalRef);

			const result = new Map<string, number>();
			for (const row of rows) {
				result.set(
					`${row.eventExternalSource}:${row.eventExternalRef}`,
					row.count,
				);
			}
			return result;
		},

		async listByEvent(
			params: ListRsvpsByEventParams,
		): Promise<EventRsvpRecord[]> {
			const rows = await db
				.select({
					id: eventRsvp.id,
					userId: eventRsvp.userId,
					userName: user.name,
					eventExternalSource: eventRsvp.eventExternalSource,
					eventExternalRef: eventRsvp.eventExternalRef,
					rsvpedAt: eventRsvp.rsvpedAt,
				})
				.from(eventRsvp)
				.innerJoin(user, eq(eventRsvp.userId, user.id))
				.where(
					and(
						eq(eventRsvp.eventExternalSource, params.eventExternalSource),
						eq(eventRsvp.eventExternalRef, params.eventExternalRef),
					),
				)
				.orderBy(eventRsvp.rsvpedAt);

			return rows.map((row) => ({
				...mapEventRecordBase(row),
				rsvpedAt: row.rsvpedAt,
			}));
		},
	};
}
