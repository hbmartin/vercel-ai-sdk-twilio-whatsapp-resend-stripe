import { and, asc, eq, lte } from "drizzle-orm";
import { z } from "zod";
import type {
	CreateFollowUpTaskParams,
	FollowUpTaskRecord,
	FollowUpTaskRepository,
	FollowUpTaskType,
} from "@/modules/introductions/application/ports/follow-up-task-repository";
import {
	asConsentWorkflowId,
	asFollowUpTaskId,
	asIntroductionId,
	type ConsentWorkflowId,
	type FollowUpTaskId,
} from "@/modules/introductions/domain";
import type { UserId } from "@/modules/kernel/domain";
import { asUserId, createDatabaseError } from "@/modules/kernel/domain";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db/index";
import { introductionFollowUpTask } from "@/modules/kernel/infrastructure/db/schema";
import { createLogger, type Logger } from "@/modules/kernel/observability";

const participantRoleSchema = z.enum(["requester", "target"]);
const followUpTaskTypeSchema = z.enum([
	"connection_check",
	"feedback_request",
	"consent_reminder",
	"admin_review",
]);
const followUpTaskStatusSchema = z.enum(["pending", "completed", "skipped"]);

export interface FollowUpTaskRepositoryDrizzleDependencies {
	db?: typeof defaultDb;
	logger?: Logger;
}

type FollowUpTaskInsert = typeof introductionFollowUpTask.$inferInsert;

function mapRow(
	row: typeof introductionFollowUpTask.$inferSelect,
): FollowUpTaskRecord {
	return {
		id: asFollowUpTaskId(row.id),
		introductionId: row.introductionId
			? asIntroductionId(row.introductionId)
			: undefined,
		workflowId: row.workflowId
			? asConsentWorkflowId(row.workflowId)
			: undefined,
		participantUserId: asUserId(row.participantUserId),
		participantRole: participantRoleSchema.parse(row.participantRole),
		taskType: followUpTaskTypeSchema.parse(row.taskType),
		dueAt: row.dueAt,
		status: followUpTaskStatusSchema.parse(row.status),
		completedAt: row.completedAt ?? undefined,
		assignedAdminId: row.assignedAdminId
			? asUserId(row.assignedAdminId)
			: undefined,
		createdAt: row.createdAt,
	};
}

function toInsertValues(params: CreateFollowUpTaskParams): FollowUpTaskInsert {
	return {
		introductionId: params.introductionId ?? null,
		workflowId: params.workflowId ?? null,
		participantUserId: params.participantUserId,
		participantRole: params.participantRole,
		taskType: params.taskType,
		dueAt: params.dueAt,
		assignedAdminId: params.assignedAdminId ?? null,
	};
}

export function createFollowUpTaskRepositoryDrizzle(
	dependencies: FollowUpTaskRepositoryDrizzleDependencies = {},
): FollowUpTaskRepository {
	const db = dependencies.db ?? defaultDb;
	const logger =
		dependencies.logger ??
		createLogger("introductions.follow-up-task.repository");

	return {
		async create(params: CreateFollowUpTaskParams) {
			try {
				const [row] = await db
					.insert(introductionFollowUpTask)
					.values(toInsertValues(params))
					.returning();
				if (!row) {
					throw createDatabaseError("create follow-up task", "missing row");
				}
				return mapRow(row);
			} catch (error) {
				logger.error({
					event: "follow_up_task.repository.create_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("create follow-up task", error);
			}
		},

		async createBatch(params: { tasks: CreateFollowUpTaskParams[] }) {
			try {
				if (params.tasks.length === 0) {
					return [];
				}
				const rows = await db
					.insert(introductionFollowUpTask)
					.values(params.tasks.map(toInsertValues))
					.onConflictDoNothing()
					.returning();
				return rows.map(mapRow);
			} catch (error) {
				logger.error({
					event: "follow_up_task.repository.create_batch_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("create follow-up tasks batch", error);
			}
		},

		async listDue(params: { now: Date }) {
			try {
				const rows = await db
					.select()
					.from(introductionFollowUpTask)
					.where(
						and(
							eq(introductionFollowUpTask.status, "pending"),
							lte(introductionFollowUpTask.dueAt, params.now),
						),
					)
					.orderBy(asc(introductionFollowUpTask.dueAt));
				return rows.map(mapRow);
			} catch (error) {
				logger.error({
					event: "follow_up_task.repository.list_due_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("list due follow-up tasks", error);
			}
		},

		async complete(params: { taskId: FollowUpTaskId; completedAt: Date }) {
			try {
				await db
					.update(introductionFollowUpTask)
					.set({
						status: "completed",
						completedAt: params.completedAt,
					})
					.where(eq(introductionFollowUpTask.id, params.taskId));
			} catch (error) {
				logger.error({
					event: "follow_up_task.repository.complete_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("complete follow-up task", error);
			}
		},

		async skip(params: { taskId: FollowUpTaskId }) {
			try {
				await db
					.update(introductionFollowUpTask)
					.set({ status: "skipped" })
					.where(eq(introductionFollowUpTask.id, params.taskId));
			} catch (error) {
				logger.error({
					event: "follow_up_task.repository.skip_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("skip follow-up task", error);
			}
		},

		async listByWorkflowId(params: { workflowId: ConsentWorkflowId }) {
			try {
				const rows = await db
					.select()
					.from(introductionFollowUpTask)
					.where(eq(introductionFollowUpTask.workflowId, params.workflowId))
					.orderBy(asc(introductionFollowUpTask.dueAt));
				return rows.map(mapRow);
			} catch (error) {
				logger.error({
					event: "follow_up_task.repository.list_by_workflow_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("list follow-up tasks by workflow", error);
			}
		},

		async getForParticipant(params: {
			workflowId: ConsentWorkflowId;
			participantUserId: UserId;
			taskType: FollowUpTaskType;
		}) {
			try {
				const [row] = await db
					.select()
					.from(introductionFollowUpTask)
					.where(
						and(
							eq(introductionFollowUpTask.workflowId, params.workflowId),
							eq(
								introductionFollowUpTask.participantUserId,
								params.participantUserId,
							),
							eq(introductionFollowUpTask.taskType, params.taskType),
							eq(introductionFollowUpTask.status, "pending"),
						),
					)
					.limit(1);
				return row ? mapRow(row) : undefined;
			} catch (error) {
				logger.error({
					event: "follow_up_task.repository.get_for_participant_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("get follow-up task for participant", error);
			}
		},
	};
}
