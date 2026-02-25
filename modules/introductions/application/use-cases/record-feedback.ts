import type { UserId } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import { resolveWorkflowFeedbackState } from "../../domain";
import type { ConsentAttemptRepository } from "../ports/consent-attempt-repository";
import type { ConsentWorkflowRepository } from "../ports/consent-workflow-repository";
import type { FollowUpTaskRepository } from "../ports/follow-up-task-repository";
import { resolveParticipantContext } from "./resolve-participant-context";

export interface RecordFeedbackDependencies {
	consentWorkflowRepository: ConsentWorkflowRepository;
	consentAttemptRepository: ConsentAttemptRepository;
	followUpTaskRepository: FollowUpTaskRepository;
	logger: Logger;
	clock: { now: () => Date };
}

export interface RecordFeedbackParams {
	userId: UserId;
	rating: number;
	feedback?: string | undefined;
}

export type RecordFeedbackResult =
	| { outcome: "recorded" }
	| { outcome: "not_found" };

export function createRecordFeedback(deps: RecordFeedbackDependencies) {
	return async function recordFeedback(
		params: RecordFeedbackParams,
	): Promise<RecordFeedbackResult> {
		const now = deps.clock.now();

		const ctx = await resolveParticipantContext({
			userId: params.userId,
			expectedStatus: "awaiting_feedback",
			consentWorkflowRepository: deps.consentWorkflowRepository,
			consentAttemptRepository: deps.consentAttemptRepository,
		});
		if (!ctx) {
			return { outcome: "not_found" };
		}

		const { workflow, role } = ctx;

		await deps.consentWorkflowRepository.updateParticipantFeedback({
			workflowId: workflow.id,
			role,
			status: "submitted",
			rating: params.rating,
			text: params.feedback,
		});

		const task = await deps.followUpTaskRepository.getForParticipant({
			workflowId: workflow.id,
			participantUserId: params.userId,
			taskType: "feedback_request",
		});
		if (task) {
			await deps.followUpTaskRepository.complete({
				taskId: task.id,
				completedAt: now,
			});
		}

		const updatedWorkflow = await deps.consentWorkflowRepository.getById({
			workflowId: workflow.id,
		});
		if (!updatedWorkflow) {
			return { outcome: "recorded" };
		}

		const feedbackState = resolveWorkflowFeedbackState(
			updatedWorkflow.requesterFeedbackStatus,
			updatedWorkflow.targetFeedbackStatus,
		);

		if (feedbackState === "feedback_received") {
			await deps.consentWorkflowRepository.updateStatus({
				workflowId: workflow.id,
				status: "feedback_received",
			});
		} else if (feedbackState === "closed_feedback_incomplete") {
			await deps.consentWorkflowRepository.updateStatus({
				workflowId: workflow.id,
				status: "closed_feedback_incomplete",
			});
		}

		deps.logger.info({
			event: "consent_workflow.feedback_recorded",
			details: {
				workflowId: workflow.id,
				userId: params.userId,
				role,
				rating: params.rating,
				feedbackState,
			},
		});

		return { outcome: "recorded" };
	};
}
