import { and, desc, eq, gte, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { EmailStatusRepository } from "@/modules/email/application/ports/email-status-repository";
import {
	asEmailStatusRecordId,
	EMAIL_STATUSES,
	type EmailStatus,
	type EmailStatusRecord,
} from "@/modules/email/domain";
import { createDatabaseError } from "@/modules/kernel/domain";
import { buildDatabaseErrorLogFields } from "@/modules/kernel/infrastructure/db/db-error-details";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db/index";
import { emailStatusLog as emailStatusLogTable } from "@/modules/kernel/infrastructure/db/schema";
import { createLogger, type Logger } from "@/modules/kernel/observability";

const emailStatusSchema = z.enum(EMAIL_STATUSES);
const metadataSchema = z.record(z.string(), z.unknown());

export interface EmailStatusRepositoryDrizzleDependencies {
	db?: typeof defaultDb;
	logger?: Logger;
}

function mapRow(
	row: typeof emailStatusLogTable.$inferSelect,
	logger: Logger,
): EmailStatusRecord | undefined {
	const statusResult = emailStatusSchema.safeParse(row.status);
	if (!statusResult.success) {
		logger.warn({
			event: "email.status.repository.invalid_status",
			details: {
				id: asEmailStatusRecordId(row.id),
				rawStatus: row.status,
			},
		});
		return;
	}
	const metadataResult = metadataSchema.safeParse(row.metadata);
	if (!metadataResult.success) {
		logger.warn({
			event: "email.status.repository.invalid_metadata",
			details: {
				id: asEmailStatusRecordId(row.id),
				rawStatus: row.status,
			},
		});
	}
	return {
		id: asEmailStatusRecordId(row.id),
		...(row.externalId ? { externalId: row.externalId } : {}),
		status: statusResult.data,
		...(metadataResult.success ? { metadata: metadataResult.data } : {}),
		createdAt: row.createdAt,
		lastUpdatedAt: row.lastUpdatedAt,
	};
}

export function createEmailStatusRepositoryDrizzle(
	deps: EmailStatusRepositoryDrizzleDependencies = {},
): EmailStatusRepository {
	const db = deps.db ?? defaultDb;
	const logger = deps.logger ?? createLogger("email.status.repository");

	return {
		async recordSendAttempt(params) {
			try {
				const [row] = await db
					.insert(emailStatusLogTable)
					.values({
						externalId: params.externalId ?? null,
						status: params.status,
						metadata: params.metadata ?? null,
						lastUpdatedAt: sql`now()`,
					})
					.returning();

				if (!row) {
					throw createDatabaseError(
						"record email send attempt",
						"missing inserted row",
					);
				}

				const mapped = mapRow(row, logger);
				if (!mapped) {
					throw createDatabaseError(
						"map recorded email send attempt",
						`invalid status value: ${row.status}`,
					);
				}

				return mapped;
			} catch (error) {
				const context = {
					externalId: params.externalId,
					status: params.status,
				};
				logger.error(
					buildDatabaseErrorLogFields({
						event: "email.status.repository.record_send_attempt_failed",
						error,
						context,
					}),
				);
				throw createDatabaseError("record email send attempt", error, context);
			}
		},

		async upsertStatusByExternalId(params) {
			try {
				const [row] = await db
					.insert(emailStatusLogTable)
					.values({
						externalId: params.externalId,
						status: params.status,
						metadata: params.metadata ?? null,
						lastUpdatedAt: sql`now()`,
					})
					.onConflictDoUpdate({
						target: emailStatusLogTable.externalId,
						targetWhere: sql`${emailStatusLogTable.externalId} IS NOT NULL`,
						set: {
							status: params.status,
							metadata: params.metadata ?? null,
							lastUpdatedAt: sql`now()`,
						},
					})
					.returning();

				if (!row) {
					throw createDatabaseError(
						"upsert email status by external id",
						"missing upserted row",
					);
				}

				const mapped = mapRow(row, logger);
				if (!mapped) {
					throw createDatabaseError(
						"map upserted email status",
						`invalid status value: ${row.status}`,
					);
				}

				return mapped;
			} catch (error) {
				const context = {
					externalId: params.externalId,
					status: params.status,
				};
				logger.error(
					buildDatabaseErrorLogFields({
						event: "email.status.repository.upsert_by_external_id_failed",
						error,
						context,
					}),
				);
				throw createDatabaseError(
					"upsert email status by external id",
					error,
					context,
				);
			}
		},

		async listRecent(params) {
			try {
				const query = db
					.select()
					.from(emailStatusLogTable)
					.orderBy(desc(emailStatusLogTable.lastUpdatedAt))
					.limit(params.limit);

				const rows = params.status
					? await query.where(eq(emailStatusLogTable.status, params.status))
					: await query;

				const records: EmailStatusRecord[] = [];
				for (const row of rows) {
					const mapped = mapRow(row, logger);
					if (mapped) {
						records.push(mapped);
					}
				}
				return records;
			} catch (error) {
				const context = { limit: params.limit, status: params.status };
				logger.error(
					buildDatabaseErrorLogFields({
						event: "email.status.repository.list_recent_failed",
						error,
						context,
					}),
				);
				throw createDatabaseError("list recent email statuses", error, context);
			}
		},

		async countByStatus(params) {
			try {
				const rows = await db
					.select({
						status: emailStatusLogTable.status,
						count: sql<number>`count(*)`,
					})
					.from(emailStatusLogTable)
					.where(
						and(
							isNotNull(emailStatusLogTable.status),
							gte(emailStatusLogTable.lastUpdatedAt, params.since),
						),
					)
					.groupBy(emailStatusLogTable.status);

				const counts: Record<EmailStatus, number> = Object.fromEntries(
					EMAIL_STATUSES.map((status) => [status, 0]),
				) as Record<EmailStatus, number>;

				for (const row of rows) {
					const statusResult = emailStatusSchema.safeParse(row.status);
					if (statusResult.success) {
						counts[statusResult.data] = Number(row.count);
					}
				}
				return counts;
			} catch (error) {
				const context = { since: params.since.toISOString() };
				logger.error(
					buildDatabaseErrorLogFields({
						event: "email.status.repository.count_by_status_failed",
						error,
						context,
					}),
				);
				throw createDatabaseError(
					"count email statuses by status",
					error,
					context,
				);
			}
		},
	};
}
