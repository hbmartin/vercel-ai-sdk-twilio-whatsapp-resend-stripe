import { and, eq, lte, notInArray, type SQL, sql } from "drizzle-orm";
import type {
	ConsentWorkflowListItem,
	ConsentWorkflowRecord,
	ConsentWorkflowRepository,
	CreateConsentWorkflowParams,
} from "@/modules/introductions/application/ports/consent-workflow-repository";
import {
	asConsentAttemptId,
	asConsentWorkflowId,
	asIntroductionId,
	asIntroductionRequestId,
	type ConsentWorkflowId,
	type IntroductionRequestId,
	PARTICIPANT_FEEDBACK_STATUSES,
	type ParticipantFeedbackStatus,
	TERMINAL_WORKFLOW_STATES_LIST,
	type WorkflowState,
} from "@/modules/introductions/domain";
import type { UserId } from "@/modules/kernel/domain";
import { asUserId, createDatabaseError } from "@/modules/kernel/domain";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db/index";
import {
	introductionConsentAttempt,
	introductionConsentWorkflow,
	introductionRequest,
} from "@/modules/kernel/infrastructure/db/schema";
import { createLogger, type Logger } from "@/modules/kernel/observability";

const TERMINAL_STATUSES: WorkflowState[] = [...TERMINAL_WORKFLOW_STATES_LIST];

export interface ConsentWorkflowRepositoryDrizzleDependencies {
	db?: typeof defaultDb;
	logger?: Logger;
	clock?: { now: () => Date };
}

function parseParticipantFeedbackStatus(params: {
	fieldName: "requesterFeedbackStatus" | "targetFeedbackStatus";
	value: string;
}): ParticipantFeedbackStatus {
	for (const status of PARTICIPANT_FEEDBACK_STATUSES) {
		if (status === params.value) {
			return status;
		}
	}

	throw createDatabaseError(
		`map consent workflow ${params.fieldName}`,
		`Invalid participant feedback status: ${params.value}`,
	);
}

function mapFeedbackFields(
	row: typeof introductionConsentWorkflow.$inferSelect,
): Pick<
	ConsentWorkflowRecord,
	| "requesterFeedbackStatus"
	| "requesterFeedbackRating"
	| "requesterFeedbackText"
	| "requesterFeedbackSubmittedAt"
	| "targetFeedbackStatus"
	| "targetFeedbackRating"
	| "targetFeedbackText"
	| "targetFeedbackSubmittedAt"
> {
	return {
		requesterFeedbackStatus: parseParticipantFeedbackStatus({
			fieldName: "requesterFeedbackStatus",
			value: row.requesterFeedbackStatus,
		}),
		requesterFeedbackRating: row.requesterFeedbackRating ?? undefined,
		requesterFeedbackText: row.requesterFeedbackText ?? undefined,
		requesterFeedbackSubmittedAt: row.requesterFeedbackSubmittedAt ?? undefined,
		targetFeedbackStatus: parseParticipantFeedbackStatus({
			fieldName: "targetFeedbackStatus",
			value: row.targetFeedbackStatus,
		}),
		targetFeedbackRating: row.targetFeedbackRating ?? undefined,
		targetFeedbackText: row.targetFeedbackText ?? undefined,
		targetFeedbackSubmittedAt: row.targetFeedbackSubmittedAt ?? undefined,
	};
}

function mapRow(
	row: typeof introductionConsentWorkflow.$inferSelect,
): ConsentWorkflowRecord {
	return {
		id: asConsentWorkflowId(row.id),
		introductionRequestId: asIntroductionRequestId(row.introductionRequestId),
		status: row.status as WorkflowState,
		activeAttemptId: row.activeAttemptId
			? asConsentAttemptId(row.activeAttemptId)
			: undefined,
		introductionId: row.introductionId
			? asIntroductionId(row.introductionId)
			: undefined,
		requesterConnectionConfirmed: row.requesterConnectionConfirmed ?? undefined,
		targetConnectionConfirmed: row.targetConnectionConfirmed ?? undefined,
		...mapFeedbackFields(row),
		followUpAttemptCount: row.followUpAttemptCount,
		nextFollowUpAt: row.nextFollowUpAt ?? undefined,
		exhaustedAt: row.exhaustedAt ?? undefined,
		createdByAdminId: row.createdByAdminId
			? asUserId(row.createdByAdminId)
			: undefined,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
	};
}

function mapListItem(
	row: typeof introductionConsentWorkflow.$inferSelect,
): ConsentWorkflowListItem {
	return {
		id: asConsentWorkflowId(row.id),
		introductionRequestId: asIntroductionRequestId(row.introductionRequestId),
		status: row.status as WorkflowState,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
	};
}

type WorkflowInsertRow = typeof introductionConsentWorkflow.$inferInsert;
type WorkflowUpdateSet = {
	[Key in keyof WorkflowInsertRow]?: WorkflowInsertRow[Key] | SQL<unknown>;
};

const WORKFLOW_STATUS_OPTIONAL_FIELDS = [
	"activeAttemptId",
	"nextFollowUpAt",
	"exhaustedAt",
	"followUpAttemptCount",
] as const;

function buildWorkflowStatusFields(
	fields: Record<string, unknown> | undefined,
): WorkflowUpdateSet {
	const result: WorkflowUpdateSet = {};
	if (!fields) {
		return result;
	}
	for (const key of WORKFLOW_STATUS_OPTIONAL_FIELDS) {
		if (fields[key] !== undefined) {
			(result as Record<string, unknown>)[key] = fields[key];
		}
	}
	if (fields["introductionId"] !== undefined) {
		const introductionIdValue = fields["introductionId"];
		if (typeof introductionIdValue === "string") {
			result.introductionId = introductionIdValue;
		}
	}
	return result;
}

function buildFeedbackUpdates(params: {
	role: "requester" | "target";
	status: ParticipantFeedbackStatus;
	rating?: number;
	text?: string;
	now: Date;
}): WorkflowUpdateSet {
	if (params.role === "requester") {
		return {
			requesterFeedbackStatus: params.status,
			...(params.rating !== undefined
				? { requesterFeedbackRating: params.rating }
				: {}),
			...(params.text !== undefined
				? { requesterFeedbackText: params.text }
				: {}),
			...(params.status === "submitted"
				? {
						requesterFeedbackSubmittedAt: sql`coalesce(${introductionConsentWorkflow.requesterFeedbackSubmittedAt}, ${params.now.toISOString()}::timestamp)`,
					}
				: {}),
		};
	}

	return {
		targetFeedbackStatus: params.status,
		...(params.rating !== undefined
			? { targetFeedbackRating: params.rating }
			: {}),
		...(params.text !== undefined ? { targetFeedbackText: params.text } : {}),
		...(params.status === "submitted"
			? {
					targetFeedbackSubmittedAt: sql`coalesce(${introductionConsentWorkflow.targetFeedbackSubmittedAt}, ${params.now.toISOString()}::timestamp)`,
				}
			: {}),
	};
}

export function createConsentWorkflowRepositoryDrizzle(
	dependencies: ConsentWorkflowRepositoryDrizzleDependencies = {},
): ConsentWorkflowRepository {
	const db = dependencies.db ?? defaultDb;
	const logger =
		dependencies.logger ??
		createLogger("introductions.consent-workflow.repository");
	const clock = dependencies.clock ?? { now: () => new Date() };

	return {
		async create(params: CreateConsentWorkflowParams) {
			try {
				const [row] = await db
					.insert(introductionConsentWorkflow)
					.values({
						introductionRequestId: params.introductionRequestId,
						createdByAdminId: params.createdByAdminId,
					})
					.returning();
				if (!row) {
					throw createDatabaseError("create consent workflow", "missing row");
				}
				return mapRow(row);
			} catch (error) {
				logger.error({
					event: "consent_workflow.repository.create_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("create consent workflow", error);
			}
		},

		async getById(params: { workflowId: ConsentWorkflowId }) {
			try {
				const [row] = await db
					.select()
					.from(introductionConsentWorkflow)
					.where(eq(introductionConsentWorkflow.id, params.workflowId))
					.limit(1);
				return row ? mapRow(row) : undefined;
			} catch (error) {
				logger.error({
					event: "consent_workflow.repository.get_by_id_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("get consent workflow by id", error);
			}
		},

		async getActiveForRequest(params: { requestId: IntroductionRequestId }) {
			try {
				const [row] = await db
					.select()
					.from(introductionConsentWorkflow)
					.where(
						and(
							eq(
								introductionConsentWorkflow.introductionRequestId,
								params.requestId,
							),
							notInArray(introductionConsentWorkflow.status, TERMINAL_STATUSES),
						),
					)
					.limit(1);
				return row ? mapRow(row) : undefined;
			} catch (error) {
				logger.error({
					event: "consent_workflow.repository.get_active_for_request_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("get active workflow for request", error);
			}
		},

		async getActiveForUser(params: { userId: UserId }) {
			try {
				const [candidateRow] = await db
					.select({ workflow: introductionConsentWorkflow })
					.from(introductionConsentWorkflow)
					.innerJoin(
						introductionConsentAttempt,
						and(
							eq(
								introductionConsentAttempt.workflowId,
								introductionConsentWorkflow.id,
							),
							eq(
								introductionConsentAttempt.id,
								introductionConsentWorkflow.activeAttemptId,
							),
						),
					)
					.where(
						and(
							eq(introductionConsentAttempt.candidateUserId, params.userId),
							notInArray(introductionConsentWorkflow.status, TERMINAL_STATUSES),
						),
					)
					.limit(1);

				if (candidateRow) {
					return mapRow(candidateRow.workflow);
				}

				const [requesterRow] = await db
					.select({ workflow: introductionConsentWorkflow })
					.from(introductionConsentWorkflow)
					.innerJoin(
						introductionRequest,
						eq(
							introductionRequest.id,
							introductionConsentWorkflow.introductionRequestId,
						),
					)
					.where(
						and(
							eq(introductionRequest.requesterUserId, params.userId),
							notInArray(introductionConsentWorkflow.status, TERMINAL_STATUSES),
						),
					)
					.limit(1);
				return requesterRow ? mapRow(requesterRow.workflow) : undefined;
			} catch (error) {
				logger.error({
					event: "consent_workflow.repository.get_active_for_user_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("get active workflow for user", error);
			}
		},

		async updateStatus(params) {
			try {
				const updates: WorkflowUpdateSet = {
					status: params.status,
					updatedAt: clock.now(),
					...buildWorkflowStatusFields(params.fields),
				};

				await db
					.update(introductionConsentWorkflow)
					.set(updates)
					.where(eq(introductionConsentWorkflow.id, params.workflowId));
			} catch (error) {
				logger.error({
					event: "consent_workflow.repository.update_status_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("update consent workflow status", error);
			}
		},

		async updateParticipantFeedback(params) {
			try {
				const now = clock.now();
				const updates: WorkflowUpdateSet = {
					updatedAt: now,
					...buildFeedbackUpdates({ ...params, now }),
				};

				await db
					.update(introductionConsentWorkflow)
					.set(updates)
					.where(eq(introductionConsentWorkflow.id, params.workflowId));
			} catch (error) {
				logger.error({
					event: "consent_workflow.repository.update_feedback_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("update participant feedback", error);
			}
		},

		async updateConnectionConfirmation(params) {
			try {
				const updates: Partial<
					typeof introductionConsentWorkflow.$inferInsert
				> = { updatedAt: clock.now() };

				if (params.role === "requester") {
					updates.requesterConnectionConfirmed = params.confirmed;
				} else {
					updates.targetConnectionConfirmed = params.confirmed;
				}

				await db
					.update(introductionConsentWorkflow)
					.set(updates)
					.where(eq(introductionConsentWorkflow.id, params.workflowId));
			} catch (error) {
				logger.error({
					event: "consent_workflow.repository.update_connection_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("update connection confirmation", error);
			}
		},

		async listDueForFollowUp(params: { now: Date }) {
			try {
				const rows = await db
					.select()
					.from(introductionConsentWorkflow)
					.where(
						and(
							lte(introductionConsentWorkflow.nextFollowUpAt, params.now),
							notInArray(introductionConsentWorkflow.status, TERMINAL_STATUSES),
						),
					);
				return rows.map(mapRow);
			} catch (error) {
				logger.error({
					event: "consent_workflow.repository.list_due_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("list workflows due for follow-up", error);
			}
		},

		async listForAdmin(params) {
			try {
				const conditions = params?.status
					? eq(introductionConsentWorkflow.status, params.status)
					: undefined;

				const rows = await db
					.select()
					.from(introductionConsentWorkflow)
					.where(conditions)
					.orderBy(introductionConsentWorkflow.createdAt);
				return rows.map(mapListItem);
			} catch (error) {
				logger.error({
					event: "consent_workflow.repository.list_for_admin_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("list consent workflows for admin", error);
			}
		},
	};
}
