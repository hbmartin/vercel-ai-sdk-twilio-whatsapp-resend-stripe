import type { UserId } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import {
	CONNECTION_CHECK_DELAY_HOURS,
	type ConsentAttemptId,
	ConsentAttemptNotFoundError,
	type ConsentWorkflowId,
	ConsentWorkflowNotFoundError,
	type IntroductionRequestId,
} from "../../domain";
import type { ConsentAttemptRepository } from "../ports/consent-attempt-repository";
import type { ConsentWorkflowRepository } from "../ports/consent-workflow-repository";
import type { FollowUpTaskRepository } from "../ports/follow-up-task-repository";
import type { IntroductionRequestRepository } from "../ports/introduction-request-repository";

export type SendIntroductionFn = (params: {
	requestId: IntroductionRequestId;
	selectedUserId: UserId;
	createdByAdminId: UserId;
	aiIntro: string;
	editedIntro: string;
}) => Promise<
	| { outcome: "sent"; requesterName: string; candidateName: string }
	| { outcome: "email_failed"; requesterName: string; candidateName: string }
	| { outcome: "conflict"; introducedAt: Date }
>;

export interface SendIntroductionFromWorkflowDependencies {
	consentWorkflowRepository: ConsentWorkflowRepository;
	consentAttemptRepository: ConsentAttemptRepository;
	introductionRequestRepository: IntroductionRequestRepository;
	followUpTaskRepository: FollowUpTaskRepository;
	sendIntroduction: SendIntroductionFn;
	logger: Logger;
	clock: { now: () => Date };
}

export interface SendIntroductionFromWorkflowParams {
	workflowId: ConsentWorkflowId;
	attemptId: ConsentAttemptId;
}

async function scheduleConnectionChecks(params: {
	deps: SendIntroductionFromWorkflowDependencies;
	workflowId: ConsentWorkflowId;
	requesterUserId: UserId;
	candidateUserId: UserId;
	now: Date;
}): Promise<void> {
	const connectionCheckDue = new Date(
		params.now.getTime() + CONNECTION_CHECK_DELAY_HOURS * 60 * 60 * 1000,
	);

	await params.deps.followUpTaskRepository.createBatch({
		tasks: [
			{
				workflowId: params.workflowId,
				participantUserId: params.requesterUserId,
				participantRole: "requester",
				taskType: "connection_check",
				dueAt: connectionCheckDue,
			},
			{
				workflowId: params.workflowId,
				participantUserId: params.candidateUserId,
				participantRole: "target",
				taskType: "connection_check",
				dueAt: connectionCheckDue,
			},
		],
	});

	await params.deps.consentWorkflowRepository.updateStatus({
		workflowId: params.workflowId,
		status: "awaiting_connection_confirmation",
		fields: { nextFollowUpAt: connectionCheckDue },
	});
}

interface ResolvedWorkflowContext {
	workflow: Awaited<ReturnType<ConsentWorkflowRepository["getById"]>> & object;
	attempt: Awaited<ReturnType<ConsentAttemptRepository["getById"]>> & object;
	requestDetail: Awaited<
		ReturnType<IntroductionRequestRepository["getDetail"]>
	> &
		object;
}

async function resolveWorkflowContext(
	deps: SendIntroductionFromWorkflowDependencies,
	params: SendIntroductionFromWorkflowParams,
): Promise<ResolvedWorkflowContext | undefined> {
	const workflow = await deps.consentWorkflowRepository.getById({
		workflowId: params.workflowId,
	});
	if (!workflow) {
		throw new ConsentWorkflowNotFoundError();
	}

	const attempt = await deps.consentAttemptRepository.getById({
		attemptId: params.attemptId,
	});
	if (!attempt) {
		throw new ConsentAttemptNotFoundError();
	}

	const requestDetail = await deps.introductionRequestRepository.getDetail({
		requestId: workflow.introductionRequestId,
	});
	if (!requestDetail) {
		deps.logger.error({
			event: "consent_workflow.send_intro.request_not_found",
			details: {
				workflowId: params.workflowId,
				requestId: workflow.introductionRequestId,
			},
		});
		return undefined;
	}

	return { workflow, attempt, requestDetail };
}

export function createSendIntroductionFromWorkflow(
	deps: SendIntroductionFromWorkflowDependencies,
) {
	return async function sendIntroductionFromWorkflow(
		params: SendIntroductionFromWorkflowParams,
	): Promise<void> {
		const now = deps.clock.now();
		const ctx = await resolveWorkflowContext(deps, params);
		if (!ctx) {
			return;
		}

		const { workflow, attempt, requestDetail } = ctx;
		const editedIntro = attempt.editedIntro ?? attempt.aiIntro ?? "";
		const adminId =
			workflow.createdByAdminId ?? requestDetail.request.requesterUserId;

		const result = await deps.sendIntroduction({
			requestId: workflow.introductionRequestId,
			selectedUserId: attempt.candidateUserId,
			createdByAdminId: adminId,
			aiIntro: attempt.aiIntro ?? editedIntro,
			editedIntro,
		});

		if (result.outcome === "conflict") {
			deps.logger.warn({
				event: "consent_workflow.send_intro.conflict",
				details: { workflowId: params.workflowId },
			});
			return;
		}

		if (result.outcome === "email_failed") {
			deps.logger.error({
				event: "consent_workflow.send_intro.email_failed",
				details: { workflowId: params.workflowId },
			});
		}

		await deps.consentWorkflowRepository.updateStatus({
			workflowId: params.workflowId,
			status: "intro_sent",
		});

		await scheduleConnectionChecks({
			deps,
			workflowId: params.workflowId,
			requesterUserId: requestDetail.request.requesterUserId,
			candidateUserId: attempt.candidateUserId,
			now,
		});

		deps.logger.info({
			event: "consent_workflow.intro_sent",
			details: {
				workflowId: params.workflowId,
				outcome: result.outcome,
				requesterName: result.requesterName,
				candidateName: result.candidateName,
			},
		});
	};
}
