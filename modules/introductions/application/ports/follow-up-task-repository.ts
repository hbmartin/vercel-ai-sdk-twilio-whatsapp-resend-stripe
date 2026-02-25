import type { UserId } from "@/modules/kernel/domain";
import type {
	ConsentWorkflowId,
	FollowUpTaskId,
	IntroductionId,
} from "../../domain";

export type FollowUpTaskType =
	| "connection_check"
	| "feedback_request"
	| "consent_reminder"
	| "admin_review";

export type FollowUpTaskStatus = "pending" | "completed" | "skipped";

export type ParticipantRole = "requester" | "target";

export interface FollowUpTaskRecord {
	id: FollowUpTaskId;
	introductionId: IntroductionId | undefined;
	workflowId: ConsentWorkflowId | undefined;
	participantUserId: UserId;
	participantRole: ParticipantRole;
	taskType: FollowUpTaskType;
	dueAt: Date;
	status: FollowUpTaskStatus;
	completedAt: Date | undefined;
	assignedAdminId: UserId | undefined;
	createdAt: Date;
}

export interface CreateFollowUpTaskParams {
	introductionId?: IntroductionId | undefined;
	workflowId?: ConsentWorkflowId | undefined;
	participantUserId: UserId;
	participantRole: ParticipantRole;
	taskType: FollowUpTaskType;
	dueAt: Date;
	assignedAdminId?: UserId | undefined;
}

export interface FollowUpTaskRepository {
	create: (params: CreateFollowUpTaskParams) => Promise<FollowUpTaskRecord>;
	createBatch: (params: {
		tasks: CreateFollowUpTaskParams[];
	}) => Promise<FollowUpTaskRecord[]>;
	listDue: (params: { now: Date }) => Promise<FollowUpTaskRecord[]>;
	complete: (params: {
		taskId: FollowUpTaskId;
		completedAt: Date;
	}) => Promise<void>;
	skip: (params: { taskId: FollowUpTaskId }) => Promise<void>;
	listByWorkflowId: (params: {
		workflowId: ConsentWorkflowId;
	}) => Promise<FollowUpTaskRecord[]>;
	getForParticipant: (params: {
		workflowId: ConsentWorkflowId;
		participantUserId: UserId;
		taskType: FollowUpTaskType;
	}) => Promise<FollowUpTaskRecord | undefined>;
}
