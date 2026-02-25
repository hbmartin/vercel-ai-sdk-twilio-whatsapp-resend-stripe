import type { UserId } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import {
	type ConsentWorkflowId,
	ConsentWorkflowNotFoundError,
	FEEDBACK_DELAY_HOURS,
	type IntroductionRequestId,
} from "../../domain";
import type { ConsentAttemptRepository } from "../ports/consent-attempt-repository";
import type { ConsentWorkflowRepository } from "../ports/consent-workflow-repository";
import type { FollowUpTaskRepository } from "../ports/follow-up-task-repository";
import type { IntroductionRequestRepository } from "../ports/introduction-request-repository";
import { resolveParticipantContext } from "./resolve-participant-context";

export interface ConfirmConnectionDependencies {
	consentWorkflowRepository: ConsentWorkflowRepository;
	consentAttemptRepository: ConsentAttemptRepository;
	followUpTaskRepository: FollowUpTaskRepository;
	introductionRequestRepository: IntroductionRequestRepository;
	logger: Logger;
	clock: { now: () => Date };
}

export interface ConfirmConnectionParams {
	userId: UserId;
	confirmed: boolean;
}

export type ConfirmConnectionResult =
	| { outcome: "confirmed" }
	| { outcome: "not_yet_recorded" }
	| { outcome: "not_found" };

export function createConfirmConnection(deps: ConfirmConnectionDependencies) {
	return async function confirmConnection(
		params: ConfirmConnectionParams,
	): Promise<ConfirmConnectionResult> {
		const now = deps.clock.now();

		const ctx = await resolveParticipantContext({
			userId: params.userId,
			expectedStatus: "awaiting_connection_confirmation",
			consentWorkflowRepository: deps.consentWorkflowRepository,
			consentAttemptRepository: deps.consentAttemptRepository,
		});
		if (!ctx) {
			return { outcome: "not_found" };
		}

		const { workflow, consentedAttempt, role } = ctx;

		await deps.consentWorkflowRepository.updateConnectionConfirmation({
			workflowId: workflow.id,
			role,
			confirmed: params.confirmed,
		});

		await completeConnectionCheckTask(deps, workflow.id, params.userId, now);

		if (!params.confirmed) {
			deps.logger.info({
				event: "consent_workflow.connection_not_confirmed",
				details: { workflowId: workflow.id, userId: params.userId, role },
			});
			return { outcome: "not_yet_recorded" };
		}

		const bothConfirmed = await transitionToFeedbackIfBothConfirmed({
			deps,
			workflow,
			consentedAttempt,
			role,
			confirmed: params.confirmed,
			now,
		});

		deps.logger.info({
			event: "consent_workflow.connection_confirmed",
			details: {
				workflowId: workflow.id,
				userId: params.userId,
				role,
				bothConfirmed,
			},
		});

		return { outcome: "confirmed" };
	};
}

async function completeConnectionCheckTask(
	deps: ConfirmConnectionDependencies,
	workflowId: ConsentWorkflowId,
	userId: UserId,
	now: Date,
): Promise<void> {
	const task = await deps.followUpTaskRepository.getForParticipant({
		workflowId,
		participantUserId: userId,
		taskType: "connection_check",
	});
	if (task) {
		await deps.followUpTaskRepository.complete({
			taskId: task.id,
			completedAt: now,
		});
	}
}

async function transitionToFeedbackIfBothConfirmed(params: {
	deps: ConfirmConnectionDependencies;
	workflow: {
		id: ConsentWorkflowId;
		introductionRequestId: IntroductionRequestId;
	};
	consentedAttempt: { candidateUserId: UserId };
	role: "requester" | "target";
	confirmed: boolean;
	now: Date;
}): Promise<boolean> {
	const { deps, workflow, consentedAttempt, role, confirmed, now } = params;

	const updatedWorkflow = await deps.consentWorkflowRepository.getById({
		workflowId: workflow.id,
	});
	if (!updatedWorkflow) {
		throw new ConsentWorkflowNotFoundError();
	}

	const requesterConfirmed =
		role === "requester"
			? confirmed
			: updatedWorkflow.requesterConnectionConfirmed === true;
	const targetConfirmed =
		role === "target"
			? confirmed
			: updatedWorkflow.targetConnectionConfirmed === true;

	if (!(requesterConfirmed && targetConfirmed)) {
		return false;
	}

	const feedbackDue = new Date(
		now.getTime() + FEEDBACK_DELAY_HOURS * 60 * 60 * 1000,
	);

	const introDetail = await deps.introductionRequestRepository.getDetail({
		requestId: workflow.introductionRequestId,
	});
	const requesterUserId = introDetail?.request.requesterUserId;
	if (!requesterUserId) {
		throw new ConsentWorkflowNotFoundError();
	}

	await deps.followUpTaskRepository.createBatch({
		tasks: [
			{
				workflowId: workflow.id,
				participantUserId: requesterUserId,
				participantRole: "requester",
				taskType: "feedback_request",
				dueAt: feedbackDue,
			},
			{
				workflowId: workflow.id,
				participantUserId: consentedAttempt.candidateUserId,
				participantRole: "target",
				taskType: "feedback_request",
				dueAt: feedbackDue,
			},
		],
	});

	await deps.consentWorkflowRepository.updateStatus({
		workflowId: workflow.id,
		status: "awaiting_feedback",
		fields: { nextFollowUpAt: feedbackDue },
	});

	return true;
}
