import { and, desc, gte, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import { createDatabaseError } from "@/modules/kernel/domain";
import { buildDatabaseErrorLogFields } from "@/modules/kernel/infrastructure/db/db-error-details";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db/index";
import { twilioDebuggerEvent as twilioDebuggerEventTable } from "@/modules/kernel/infrastructure/db/schema";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { DebuggerEventRepository } from "../../application/ports/debugger-event-repository";
import {
	asResourceSid,
	asTwilioDebuggerEventId,
	asTwilioSid,
	asUrlString,
	TWILIO_DEBUGGER_LEVELS,
	type TwilioDebuggerEvent,
	type TwilioDebuggerLevel,
} from "../../domain";
import { twilioWebhookDetailsSchema } from "../../transport/http/twilio-webhook";

const twilioDebuggerLevelSchema = z.enum(TWILIO_DEBUGGER_LEVELS);

export interface DebuggerEventRepositoryDependencies {
	db?: typeof defaultDb;
	logger?: Logger;
}

function mapDebuggerEventRow(
	row: typeof twilioDebuggerEventTable.$inferSelect,
): TwilioDebuggerEvent | null {
	const levelResult = twilioDebuggerLevelSchema.safeParse(row.level);
	if (!levelResult.success) {
		return null;
	}

	const webhookResult = twilioWebhookDetailsSchema.safeParse(
		row.webhookDetails,
	);

	return {
		id: asTwilioDebuggerEventId(row.id),
		twilioSid: asTwilioSid(row.twilioSid),
		level: levelResult.data,
		...(row.errorCode && { errorCode: row.errorCode }),
		...(row.resourceSid && { resourceSid: asResourceSid(row.resourceSid) }),
		...(row.moreInfoUrl && { moreInfoUrl: asUrlString(row.moreInfoUrl) }),
		...(webhookResult.success && {
			webhookDetails: webhookResult.data,
		}),
		receivedAt: row.receivedAt,
	};
}

export function createDebuggerEventRepository(
	dependencies: DebuggerEventRepositoryDependencies = {},
): DebuggerEventRepository {
	const db = dependencies.db ?? defaultDb;
	const logger =
		dependencies.logger ?? createLogger("twilio.debugger.repository");

	return {
		async save(event: TwilioDebuggerEvent): Promise<void> {
			try {
				await db
					.insert(twilioDebuggerEventTable)
					.values({
						id: event.id,
						twilioSid: event.twilioSid,
						level: event.level,
						errorCode: event.errorCode ?? null,
						resourceSid: event.resourceSid ?? null,
						moreInfoUrl: event.moreInfoUrl ?? null,
						webhookDetails: event.webhookDetails ?? null,
						receivedAt: event.receivedAt,
					})
					.onConflictDoNothing({
						target: twilioDebuggerEventTable.twilioSid,
					});
			} catch (error) {
				const context = { twilioSid: event.twilioSid };
				logger.error(
					buildDatabaseErrorLogFields({
						event: "twilio.debugger.repository.save_failed",
						error,
						context,
					}),
				);
				throw createDatabaseError("save debugger event", error, context);
			}
		},
		async listRecent(params: {
			limit: number;
		}): Promise<TwilioDebuggerEvent[]> {
			try {
				const rows = await db
					.select()
					.from(twilioDebuggerEventTable)
					.orderBy(desc(twilioDebuggerEventTable.receivedAt))
					.limit(params.limit);

				const events: TwilioDebuggerEvent[] = [];
				for (const row of rows) {
					const mapped = mapDebuggerEventRow(row);
					if (mapped) {
						events.push(mapped);
					}
				}
				return events;
			} catch (error) {
				const context = { limit: params.limit };
				logger.error(
					buildDatabaseErrorLogFields({
						event: "twilio.debugger.repository.list_recent_failed",
						error,
						context,
					}),
				);
				throw createDatabaseError(
					"list recent debugger events",
					error,
					context,
				);
			}
		},
		async countByLevel(params: {
			since: Date;
		}): Promise<Record<TwilioDebuggerLevel, number>> {
			try {
				const rows = await db
					.select({
						level: twilioDebuggerEventTable.level,
						count: sql<number>`count(*)`,
					})
					.from(twilioDebuggerEventTable)
					.where(
						and(
							isNotNull(twilioDebuggerEventTable.level),
							gte(twilioDebuggerEventTable.receivedAt, params.since),
						),
					)
					.groupBy(twilioDebuggerEventTable.level);

				const counts = {} as Record<TwilioDebuggerLevel, number>;
				for (const level of TWILIO_DEBUGGER_LEVELS) {
					counts[level] = 0;
				}
				for (const row of rows) {
					const levelResult = twilioDebuggerLevelSchema.safeParse(row.level);
					if (levelResult.success) {
						counts[levelResult.data] = Number(row.count);
					}
				}
				return counts;
			} catch (error) {
				const context = { since: params.since.toISOString() };
				logger.error(
					buildDatabaseErrorLogFields({
						event: "twilio.debugger.repository.count_by_level_failed",
						error,
						context,
					}),
				);
				throw createDatabaseError(
					"count debugger events by level",
					error,
					context,
				);
			}
		},
	};
}
