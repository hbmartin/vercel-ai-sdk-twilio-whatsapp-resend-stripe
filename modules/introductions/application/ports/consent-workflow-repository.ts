import type { UserId } from "@/modules/kernel/domain";
import type {
	ConsentAttemptId,
	ConsentWorkflowId,
	IntroductionId,
	IntroductionRequestId,
	ParticipantFeedbackStatus,
	WorkflowState,
} from "../../domain";

export interface ConsentWorkflowRecord {
	id: ConsentWorkflowId;
	introductionRequestId: IntroductionRequestId;
	status: WorkflowState;
	activeAttemptId: ConsentAttemptId | undefined;
	introductionId: IntroductionId | undefined;
	requesterConnectionConfirmed: boolean | undefined;
	targetConnectionConfirmed: boolean | undefined;
	requesterFeedbackStatus: ParticipantFeedbackStatus;
	requesterFeedbackRating: number | undefined;
	requesterFeedbackText: string | undefined;
	requesterFeedbackSubmittedAt: Date | undefined;
	targetFeedbackStatus: ParticipantFeedbackStatus;
	targetFeedbackRating: number | undefined;
	targetFeedbackText: string | undefined;
	targetFeedbackSubmittedAt: Date | undefined;
	followUpAttemptCount: number;
	nextFollowUpAt: Date | undefined;
	exhaustedAt: Date | undefined;
	createdByAdminId: UserId | undefined;
	createdAt: Date;
	updatedAt: Date;
}

export interface CreateConsentWorkflowParams {
	introductionRequestId: IntroductionRequestId;
	createdByAdminId: UserId;
}

export interface ConsentWorkflowListItem {
	id: ConsentWorkflowId;
	introductionRequestId: IntroductionRequestId;
	status: WorkflowState;
	createdAt: Date;
	updatedAt: Date;
}

export interface ConsentWorkflowRepository {
	create: (
		params: CreateConsentWorkflowParams,
	) => Promise<ConsentWorkflowRecord>;
	getById: (params: {
		workflowId: ConsentWorkflowId;
	}) => Promise<ConsentWorkflowRecord | undefined>;
	getActiveForRequest: (params: {
		requestId: IntroductionRequestId;
	}) => Promise<ConsentWorkflowRecord | undefined>;
	getActiveForUser: (params: {
		userId: UserId;
	}) => Promise<ConsentWorkflowRecord | undefined>;
	updateStatus: (params: {
		workflowId: ConsentWorkflowId;
		status: WorkflowState;
		fields?: Partial<
			Pick<
				ConsentWorkflowRecord,
				| "activeAttemptId"
				| "introductionId"
				| "nextFollowUpAt"
				| "exhaustedAt"
				| "followUpAttemptCount"
			>
		>;
	}) => Promise<void>;
	updateParticipantFeedback: (params: {
		workflowId: ConsentWorkflowId;
		role: "requester" | "target";
		status: ParticipantFeedbackStatus;
		rating?: number | undefined;
		text?: string | undefined;
	}) => Promise<void>;
	updateConnectionConfirmation: (params: {
		workflowId: ConsentWorkflowId;
		role: "requester" | "target";
		confirmed: boolean;
	}) => Promise<void>;
	listDueForFollowUp: (params: {
		now: Date;
	}) => Promise<ConsentWorkflowRecord[]>;
	listForAdmin: (params?: {
		status?: WorkflowState | undefined;
	}) => Promise<ConsentWorkflowListItem[]>;
}
