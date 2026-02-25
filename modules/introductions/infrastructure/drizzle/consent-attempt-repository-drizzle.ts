import { and, asc, count, eq, gte, inArray, lte } from "drizzle-orm";
import type {
	ConsentAttemptRecord,
	ConsentAttemptRepository,
	CreateAttemptParams,
} from "@/modules/introductions/application/ports/consent-attempt-repository";
import {
	type AttemptState,
	asConsentAttemptId,
	asConsentWorkflowId,
	type ConsentAttemptId,
	type ConsentWorkflowId,
} from "@/modules/introductions/domain";
import type { UserId } from "@/modules/kernel/domain";
import {
	asUserId,
	createDatabaseError,
	DatabaseError,
} from "@/modules/kernel/domain";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db/index";
import { introductionConsentAttempt } from "@/modules/kernel/infrastructure/db/schema";
import { createLogger, type Logger } from "@/modules/kernel/observability";

const ACTIVE_REQUEST_STATUSES = [
	"requested_whatsapp",
	"requested_email_fallback",
] as const;

export interface ConsentAttemptRepositoryDrizzleDependencies {
	db?: typeof defaultDb;
	logger?: Logger;
}

function mapRow(
	row: typeof introductionConsentAttempt.$inferSelect,
): ConsentAttemptRecord {
	return {
		id: asConsentAttemptId(row.id),
		workflowId: asConsentWorkflowId(row.workflowId),
		candidateUserId: asUserId(row.candidateUserId),
		position: row.position,
		status: row.status as AttemptState,
		aiIntro: row.aiIntro ?? undefined,
		editedIntro: row.editedIntro ?? undefined,
		requestedAt: row.requestedAt ?? undefined,
		fallbackRequestedAt: row.fallbackRequestedAt ?? undefined,
		respondedAt: row.respondedAt ?? undefined,
		timedOutAt: row.timedOutAt ?? undefined,
		expiresAt: row.expiresAt ?? undefined,
		sourceChannel: row.sourceChannel ?? undefined,
		responseChannel: row.responseChannel ?? undefined,
		responseText: row.responseText ?? undefined,
		declineReason: row.declineReason ?? undefined,
		followUpAttemptCount: row.followUpAttemptCount,
		nextFollowUpAt: row.nextFollowUpAt ?? undefined,
		attemptVersion: row.attemptVersion,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
	};
}

type AttemptInsert = Partial<typeof introductionConsentAttempt.$inferInsert>;

const ATTEMPT_OPTIONAL_FIELDS = [
	"requestedAt",
	"fallbackRequestedAt",
	"respondedAt",
	"timedOutAt",
	"expiresAt",
	"sourceChannel",
	"responseChannel",
	"responseText",
	"declineReason",
	"followUpAttemptCount",
	"nextFollowUpAt",
] as const;

function buildAttemptUpdateFields(
	fields: Record<string, unknown> | undefined,
): AttemptInsert {
	const result: AttemptInsert = {};
	if (!fields) {
		return result;
	}
	for (const key of ATTEMPT_OPTIONAL_FIELDS) {
		if (fields[key] !== undefined) {
			(result as Record<string, unknown>)[key] = fields[key];
		}
	}
	return result;
}

function logAndTranslateDatabaseError(params: {
	logger: Logger;
	event: string;
	operation: string;
	error: unknown;
}): DatabaseError {
	if (params.error instanceof DatabaseError) {
		return params.error;
	}
	params.logger.error({
		event: params.event,
		error:
			params.error instanceof Error
				? params.error.message
				: String(params.error),
		exception: params.error instanceof Error ? params.error : undefined,
	});
	return createDatabaseError(params.operation, params.error);
}

export function createConsentAttemptRepositoryDrizzle(
	dependencies: ConsentAttemptRepositoryDrizzleDependencies = {},
): ConsentAttemptRepository {
	const db = dependencies.db ?? defaultDb;
	const logger =
		dependencies.logger ??
		createLogger("introductions.consent-attempt.repository");

	return {
		async createBatch(params: { attempts: CreateAttemptParams[] }) {
			try {
				if (params.attempts.length === 0) {
					return [];
				}
				const rows = await db
					.insert(introductionConsentAttempt)
					.values(
						params.attempts.map((a) => ({
							workflowId: a.workflowId,
							candidateUserId: a.candidateUserId,
							position: a.position,
							aiIntro: a.aiIntro ?? null,
							editedIntro: a.editedIntro ?? null,
						})),
					)
					.returning();
				return rows.map(mapRow);
			} catch (error) {
				logger.error({
					event: "consent_attempt.repository.create_batch_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("create consent attempts", error);
			}
		},

		async getById(params: { attemptId: ConsentAttemptId }) {
			try {
				const [row] = await db
					.select()
					.from(introductionConsentAttempt)
					.where(eq(introductionConsentAttempt.id, params.attemptId))
					.limit(1);
				return row ? mapRow(row) : undefined;
			} catch (error) {
				logger.error({
					event: "consent_attempt.repository.get_by_id_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("get consent attempt by id", error);
			}
		},

		async getActiveForWorkflow(params: { workflowId: ConsentWorkflowId }) {
			try {
				const [row] = await db
					.select()
					.from(introductionConsentAttempt)
					.where(
						and(
							eq(introductionConsentAttempt.workflowId, params.workflowId),
							inArray(introductionConsentAttempt.status, [
								...ACTIVE_REQUEST_STATUSES,
							]),
						),
					)
					.limit(1);
				return row ? mapRow(row) : undefined;
			} catch (error) {
				logger.error({
					event: "consent_attempt.repository.get_active_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("get active attempt for workflow", error);
			}
		},

		async getPendingForUser(params: { candidateUserId: UserId }) {
			try {
				const [row] = await db
					.select()
					.from(introductionConsentAttempt)
					.where(
						and(
							eq(
								introductionConsentAttempt.candidateUserId,
								params.candidateUserId,
							),
							inArray(introductionConsentAttempt.status, [
								...ACTIVE_REQUEST_STATUSES,
							]),
						),
					)
					.limit(1);
				return row ? mapRow(row) : undefined;
			} catch (error) {
				logger.error({
					event: "consent_attempt.repository.get_pending_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("get pending attempt for user", error);
			}
		},

		async updateStatus(params) {
			try {
				const updates: AttemptInsert = {
					status: params.status,
					attemptVersion: params.expectedVersion + 1,
					updatedAt: new Date(),
					...buildAttemptUpdateFields(params.fields),
				};

				const result = await db
					.update(introductionConsentAttempt)
					.set(updates)
					.where(
						and(
							eq(introductionConsentAttempt.id, params.attemptId),
							eq(
								introductionConsentAttempt.attemptVersion,
								params.expectedVersion,
							),
						),
					)
					.returning({ id: introductionConsentAttempt.id });

				if (result.length === 0) {
					throw createDatabaseError(
						"update consent attempt status",
						"optimistic concurrency conflict",
					);
				}
			} catch (error) {
				throw logAndTranslateDatabaseError({
					logger,
					event: "consent_attempt.repository.update_status_failed",
					operation: "update consent attempt status",
					error,
				});
			}
		},

		async countRecentForRecipient(params: {
			candidateUserId: UserId;
			since: Date;
		}) {
			try {
				const [row] = await db
					.select({ count: count() })
					.from(introductionConsentAttempt)
					.where(
						and(
							eq(
								introductionConsentAttempt.candidateUserId,
								params.candidateUserId,
							),
							gte(introductionConsentAttempt.createdAt, params.since),
						),
					);
				return row?.count ?? 0;
			} catch (error) {
				logger.error({
					event: "consent_attempt.repository.count_recent_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("count recent consent attempts", error);
			}
		},

		async listByWorkflowId(params: { workflowId: ConsentWorkflowId }) {
			try {
				const rows = await db
					.select()
					.from(introductionConsentAttempt)
					.where(eq(introductionConsentAttempt.workflowId, params.workflowId))
					.orderBy(asc(introductionConsentAttempt.position));
				return rows.map(mapRow);
			} catch (error) {
				logger.error({
					event: "consent_attempt.repository.list_by_workflow_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("list consent attempts by workflow", error);
			}
		},

		async getNextQueued(params: { workflowId: ConsentWorkflowId }) {
			try {
				const [row] = await db
					.select()
					.from(introductionConsentAttempt)
					.where(
						and(
							eq(introductionConsentAttempt.workflowId, params.workflowId),
							eq(introductionConsentAttempt.status, "queued"),
						),
					)
					.orderBy(asc(introductionConsentAttempt.position))
					.limit(1);
				return row ? mapRow(row) : undefined;
			} catch (error) {
				logger.error({
					event: "consent_attempt.repository.get_next_queued_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("get next queued consent attempt", error);
			}
		},

		async listExpiredWhatsApp(params: { now: Date }) {
			try {
				const rows = await db
					.select()
					.from(introductionConsentAttempt)
					.where(
						and(
							eq(introductionConsentAttempt.status, "requested_whatsapp"),
							lte(introductionConsentAttempt.expiresAt, params.now),
						),
					);
				return rows.map(mapRow);
			} catch (error) {
				logger.error({
					event: "consent_attempt.repository.list_expired_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError(
					"list expired WhatsApp consent attempts",
					error,
				);
			}
		},
	};
}
