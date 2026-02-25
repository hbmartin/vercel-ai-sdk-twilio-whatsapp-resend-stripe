import type { UserId } from "@/modules/kernel/domain";
import type {
	AttemptState,
	ConsentAttemptId,
	ConsentWorkflowId,
} from "../../domain";

export interface ConsentAttemptRecord {
	id: ConsentAttemptId;
	workflowId: ConsentWorkflowId;
	candidateUserId: UserId;
	position: number;
	status: AttemptState;
	aiIntro: string | undefined;
	editedIntro: string | undefined;
	requestedAt: Date | undefined;
	fallbackRequestedAt: Date | undefined;
	respondedAt: Date | undefined;
	timedOutAt: Date | undefined;
	expiresAt: Date | undefined;
	sourceChannel: string | undefined;
	responseChannel: string | undefined;
	responseText: string | undefined;
	declineReason: string | undefined;
	followUpAttemptCount: number;
	nextFollowUpAt: Date | undefined;
	attemptVersion: number;
	createdAt: Date;
	updatedAt: Date;
}

export interface CreateAttemptParams {
	workflowId: ConsentWorkflowId;
	candidateUserId: UserId;
	position: number;
	aiIntro?: string | undefined;
	editedIntro?: string | undefined;
}

export interface ConsentAttemptRepository {
	createBatch: (params: {
		attempts: CreateAttemptParams[];
	}) => Promise<ConsentAttemptRecord[]>;
	getById: (params: {
		attemptId: ConsentAttemptId;
	}) => Promise<ConsentAttemptRecord | undefined>;
	getActiveForWorkflow: (params: {
		workflowId: ConsentWorkflowId;
	}) => Promise<ConsentAttemptRecord | undefined>;
	getPendingForUser: (params: {
		candidateUserId: UserId;
	}) => Promise<ConsentAttemptRecord | undefined>;
	updateStatus: (params: {
		attemptId: ConsentAttemptId;
		status: AttemptState;
		fields?: Partial<
			Pick<
				ConsentAttemptRecord,
				| "requestedAt"
				| "fallbackRequestedAt"
				| "respondedAt"
				| "timedOutAt"
				| "expiresAt"
				| "sourceChannel"
				| "responseChannel"
				| "responseText"
				| "declineReason"
				| "followUpAttemptCount"
				| "nextFollowUpAt"
			>
		>;
		expectedVersion: number;
	}) => Promise<void>;
	countRecentForRecipient: (params: {
		candidateUserId: UserId;
		since: Date;
	}) => Promise<number>;
	listByWorkflowId: (params: {
		workflowId: ConsentWorkflowId;
	}) => Promise<ConsentAttemptRecord[]>;
	getNextQueued: (params: {
		workflowId: ConsentWorkflowId;
	}) => Promise<ConsentAttemptRecord | undefined>;
	listExpiredWhatsApp: (params: {
		now: Date;
	}) => Promise<ConsentAttemptRecord[]>;
}
