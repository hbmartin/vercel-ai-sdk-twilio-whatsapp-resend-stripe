import { and, eq, gte, isNotNull, lt, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { isRecord } from "@/modules/kernel";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import {
	asMessageSid,
	type DeliveryStatus,
	e164PhoneNumberSchema,
	type MessageSid,
	parseDeliveryStatus,
	TERMINAL_STATUSES,
} from "@/modules/kernel/domain";
import { buildDatabaseErrorLogFields } from "@/modules/kernel/infrastructure/db/db-error-details";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db/index";
import { webhookLog as webhookLogTable } from "@/modules/kernel/infrastructure/db/schema";
import { createDefaultClock } from "@/modules/kernel/infrastructure/default-ports";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type {
	ClaimFailureReason,
	ClaimForProcessingParams,
	ClaimOutcome,
	CountByDeliveryStatusParams,
	CreatePendingWebhookLogParams,
	FindStuckDeliveryStatusesParams,
	PendingLogOutcome,
	StuckDeliveryStatusRecord,
	UpdateDeliveryStatusParams,
	UpdateDeliveryStatusResult,
	WebhookLogInput,
	WebhookLogInputWithMessageSid,
	WebhookLogRepository,
} from "../../application/ports/webhook-log-repository";
import {
	asWebhookLogId,
	WEBHOOK_STATUSES,
	type WebhookDirection,
	type WebhookLog,
	type WebhookStatus,
} from "../../domain";

const webhookDirectionSchema = z.enum(["inbound", "outbound"]);
const webhookStatusSchema = z.enum(WEBHOOK_STATUSES);

function parseDirection(
	value: string | null | undefined,
): WebhookDirection | null {
	if (!value) {
		return null;
	}
	const result = webhookDirectionSchema.safeParse(value);
	return result.success ? result.data : null;
}

function parseStatus(value: string | null | undefined): WebhookStatus | null {
	if (!value) {
		return null;
	}
	const result = webhookStatusSchema.safeParse(value);
	return result.success ? result.data : null;
}

const statusToClaimFailureReason: Record<WebhookStatus, ClaimFailureReason> = {
	pending: "already_claimed",
	processing: "already_processing",
	processed: "already_processed",
	processing_error: "processing_error",
	received: "already_claimed",
	sent: "already_claimed",
	not_sent: "processing_error",
	send_failed: "processing_error",
	typing_failed: "processing_error",
	escalation_ai_failure: "processing_error",
	escalation_tool_failure: "processing_error",
	invalid_payload: "processing_error",
	pending_log_failed: "processing_error",
};

export interface WebhookLogRepositoryDependencies {
	db?: typeof defaultDb;
	logger?: Logger;
	clock?: Clock;
}

function setUpdate<K extends keyof typeof webhookLogTable.$inferInsert>(
	target: Partial<typeof webhookLogTable.$inferInsert>,
	key: K,
	value: (typeof webhookLogTable.$inferInsert)[K] | undefined,
): void {
	if (value !== undefined) {
		target[key] = value;
	}
}

function mapWebhookLog(row: typeof webhookLogTable.$inferSelect): WebhookLog {
	const payload = isRecord(row.payload) ? row.payload : null;
	return {
		id: asWebhookLogId(row.id),
		source: row.source,
		direction: parseDirection(row.direction),
		status: parseStatus(row.status),
		deliveryStatus: row.deliveryStatus
			? (parseDeliveryStatus(row.deliveryStatus) ?? null)
			: null,
		deliveryStatusUpdatedAt: row.deliveryStatusUpdatedAt ?? null,
		requestUrl: row.requestUrl ?? null,
		messageSid: row.messageSid ? asMessageSid(row.messageSid) : null,
		fromNumber: row.fromNumber
			? e164PhoneNumberSchema.parse(row.fromNumber)
			: null,
		toNumber: row.toNumber ? e164PhoneNumberSchema.parse(row.toNumber) : null,
		payload,
		error: row.error ?? null,
		createdAt: row.createdAt,
	};
}

function buildWebhookLogUpdates(
	entry: WebhookLogInputWithMessageSid,
): Partial<typeof webhookLogTable.$inferInsert> {
	const updates: Partial<typeof webhookLogTable.$inferInsert> = {};

	setUpdate(updates, "direction", entry.direction);
	setUpdate(updates, "status", entry.status);
	setUpdate(updates, "requestUrl", entry.requestUrl);
	setUpdate(updates, "fromNumber", entry.fromNumber);
	setUpdate(updates, "toNumber", entry.toNumber);
	setUpdate(updates, "payload", entry.payload);
	setUpdate(updates, "error", entry.error);

	return updates;
}

function buildInsertValues(
	input: WebhookLogInput,
	clock: Clock,
): typeof webhookLogTable.$inferInsert {
	return {
		source: input.source,
		direction: input.direction ?? null,
		status: input.status ?? null,
		deliveryStatus: null,
		deliveryStatusUpdatedAt: null,
		requestUrl: input.requestUrl ?? null,
		messageSid: input.messageSid ?? null,
		fromNumber: input.fromNumber ?? null,
		toNumber: input.toNumber ?? null,
		payload: input.payload ?? null,
		error: input.error ?? null,
		createdAt: clock.now(),
	};
}

function logWebhookProcessingError(params: {
	logger: Logger;
	event: string;
	messageSid: MessageSid;
	source?: string;
	requestUrl?: string | null;
	error: unknown;
}): void {
	params.logger.error(
		buildDatabaseErrorLogFields({
			event: params.event,
			error: params.error,
			context: {
				messageSid: params.messageSid,
				source: params.source,
				requestUrl: params.requestUrl,
			},
		}),
	);
}

export function createWebhookLogRepository(
	dependencies: WebhookLogRepositoryDependencies = {},
): WebhookLogRepository {
	const db = dependencies.db ?? defaultDb;
	const logger = dependencies.logger ?? createLogger("webhooks.repository");
	const clock = dependencies.clock ?? createDefaultClock();

	return {
		async getByMessageSid(messageSid: MessageSid): Promise<WebhookLog | null> {
			try {
				const [row] = await db
					.select()
					.from(webhookLogTable)
					.where(eq(webhookLogTable.messageSid, messageSid))
					.limit(1);
				return row ? mapWebhookLog(row) : null;
			} catch (error) {
				logger.error(
					buildDatabaseErrorLogFields({
						event: "webhooks.repository.get_by_message_sid_failed",
						error,
						context: { messageSid },
					}),
				);
				return null;
			}
		},
		async getDeliveryStatus(
			messageSid: MessageSid,
		): Promise<DeliveryStatus | null> {
			try {
				const [row] = await db
					.select({ deliveryStatus: webhookLogTable.deliveryStatus })
					.from(webhookLogTable)
					.where(eq(webhookLogTable.messageSid, messageSid))
					.limit(1);
				const raw = row?.deliveryStatus;
				return raw ? (parseDeliveryStatus(raw) ?? null) : null;
			} catch (error) {
				logger.error(
					buildDatabaseErrorLogFields({
						event: "webhooks.repository.get_delivery_status_failed",
						error,
						context: { messageSid },
					}),
				);
				return null;
			}
		},
		async createPending(
			params: CreatePendingWebhookLogParams,
		): Promise<PendingLogOutcome> {
			try {
				const [created] = await db
					.insert(webhookLogTable)
					.values({
						source: params.source,
						direction: "inbound",
						status: "pending",
						requestUrl: params.requestUrl,
						messageSid: params.messageSid,
						fromNumber: params.fromNumber,
						toNumber: params.toNumber,
						payload: params.payload,
						createdAt: clock.now(),
					})
					.onConflictDoNothing({
						target: webhookLogTable.messageSid,
					})
					.returning({ id: webhookLogTable.id });

				return created
					? { outcome: "created", id: asWebhookLogId(created.id) }
					: { outcome: "duplicate" };
			} catch (error) {
				logWebhookProcessingError({
					logger,
					event: "webhooks.repository.create_pending_failed",
					messageSid: params.messageSid,
					source: params.source,
					requestUrl: params.requestUrl,
					error,
				});
				return { outcome: "error" };
			}
		},
		async tryClaimForProcessing(
			params: ClaimForProcessingParams,
		): Promise<ClaimOutcome> {
			try {
				const [updated] = await db
					.update(webhookLogTable)
					.set({ status: "processing", requestUrl: params.requestUrl })
					.where(
						and(
							eq(webhookLogTable.messageSid, params.messageSid),
							eq(webhookLogTable.status, "pending"),
						),
					)
					.returning({ id: webhookLogTable.id });

				if (updated) {
					return { claimed: true };
				}

				const [existing] = await db
					.select({ status: webhookLogTable.status })
					.from(webhookLogTable)
					.where(eq(webhookLogTable.messageSid, params.messageSid))
					.limit(1);

				if (!existing) {
					return { claimed: false, reason: "not_found" };
				}
				const parsedStatus = parseStatus(existing.status);
				if (!parsedStatus) {
					return { claimed: false, reason: "processing_error" };
				}
				return {
					claimed: false,
					reason: statusToClaimFailureReason[parsedStatus],
				};
			} catch (error) {
				logWebhookProcessingError({
					logger,
					event: "webhooks.repository.claim_for_processing_failed",
					messageSid: params.messageSid,
					source: params.source,
					requestUrl: params.requestUrl,
					error,
				});
				return { claimed: false, reason: "db_error" };
			}
		},
		async upsertByMessageSid(
			entry: WebhookLogInputWithMessageSid,
		): Promise<WebhookLog | null> {
			const updates = buildWebhookLogUpdates(entry);

			if (Object.keys(updates).length === 0) {
				return null;
			}

			try {
				const [row] = await db
					.insert(webhookLogTable)
					.values(buildInsertValues(entry, clock))
					.onConflictDoUpdate({
						target: webhookLogTable.messageSid,
						set: updates,
					})
					.returning();

				return row ? mapWebhookLog(row) : null;
			} catch (error) {
				logger.error(
					buildDatabaseErrorLogFields({
						event: "webhooks.repository.upsert_failed",
						error,
						context: {
							messageSid: entry.messageSid,
							source: entry.source,
							requestUrl: entry.requestUrl,
						},
					}),
				);
				return null;
			}
		},
		async updateDeliveryStatus(
			params: UpdateDeliveryStatusParams,
		): Promise<UpdateDeliveryStatusResult | null> {
			try {
				const baseCondition = eq(webhookLogTable.messageSid, params.messageSid);
				const whereClause =
					params.expectedStatus === undefined
						? baseCondition
						: and(
								baseCondition,
								sql`${webhookLogTable.deliveryStatus} IS NOT DISTINCT FROM ${params.expectedStatus}`,
							);

				const [row] = await db
					.update(webhookLogTable)
					.set({
						deliveryStatus: params.deliveryStatus,
						deliveryStatusUpdatedAt: params.deliveryStatusUpdatedAt,
					})
					.where(whereClause)
					.returning({ messageSid: webhookLogTable.messageSid });

				if (!row?.messageSid) {
					return null;
				}

				return {
					previousStatus:
						params.expectedStatus === undefined ? null : params.expectedStatus,
				};
			} catch (error) {
				logger.error(
					buildDatabaseErrorLogFields({
						event: "webhooks.repository.update_delivery_status_failed",
						error,
						context: { messageSid: params.messageSid },
					}),
				);
				return null;
			}
		},
		async findStuckDeliveryStatuses(
			params: FindStuckDeliveryStatusesParams,
		): Promise<StuckDeliveryStatusRecord[]> {
			try {
				const rows = await db
					.select({
						messageSid: webhookLogTable.messageSid,
						deliveryStatus: webhookLogTable.deliveryStatus,
					})
					.from(webhookLogTable)
					.where(
						and(
							isNotNull(webhookLogTable.messageSid),
							isNotNull(webhookLogTable.deliveryStatus),
							isNotNull(webhookLogTable.deliveryStatusUpdatedAt),
							notInArray(webhookLogTable.deliveryStatus, [
								...TERMINAL_STATUSES,
							]),
							lt(webhookLogTable.deliveryStatusUpdatedAt, params.olderThan),
						),
					)
					.limit(params.limit);

				const results: StuckDeliveryStatusRecord[] = [];
				for (const row of rows) {
					if (!(row.messageSid && row.deliveryStatus)) {
						continue;
					}
					const parsed = parseDeliveryStatus(row.deliveryStatus);
					if (!parsed) {
						continue;
					}
					results.push({
						messageSid: asMessageSid(row.messageSid),
						deliveryStatus: parsed,
					});
				}
				return results;
			} catch (error) {
				logger.error(
					buildDatabaseErrorLogFields({
						event: "webhooks.repository.find_stuck_delivery_status_failed",
						error,
						context: {},
					}),
				);
				return [];
			}
		},
		async countByDeliveryStatus(
			params: CountByDeliveryStatusParams,
		): Promise<Partial<Record<DeliveryStatus, number>>> {
			try {
				const rows = await db
					.select({
						deliveryStatus: webhookLogTable.deliveryStatus,
						count: sql<number>`count(*)`,
					})
					.from(webhookLogTable)
					.where(
						and(
							isNotNull(webhookLogTable.deliveryStatus),
							isNotNull(webhookLogTable.deliveryStatusUpdatedAt),
							gte(webhookLogTable.deliveryStatusUpdatedAt, params.since),
						),
					)
					.groupBy(webhookLogTable.deliveryStatus);

				const counts: Partial<Record<DeliveryStatus, number>> = {};
				for (const row of rows) {
					if (!row.deliveryStatus) {
						continue;
					}
					const parsed = parseDeliveryStatus(row.deliveryStatus);
					if (parsed) {
						counts[parsed] = Number(row.count);
					}
				}
				return counts;
			} catch (error) {
				logger.error(
					buildDatabaseErrorLogFields({
						event: "webhooks.repository.count_by_delivery_status_failed",
						error,
						context: {},
					}),
				);
				return {};
			}
		},
		async save(params: WebhookLogInput): Promise<void> {
			try {
				await db
					.insert(webhookLogTable)
					.values(buildInsertValues(params, clock));
			} catch (error) {
				logger.error(
					buildDatabaseErrorLogFields({
						event: "webhooks.repository.save_failed",
						error,
						context: {
							messageSid: params.messageSid,
							source: params.source,
							requestUrl: params.requestUrl,
						},
					}),
				);
			}
		},
	};
}
