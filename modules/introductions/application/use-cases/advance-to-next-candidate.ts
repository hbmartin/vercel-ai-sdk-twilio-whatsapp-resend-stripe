import type { Logger } from "@/modules/kernel/observability";
import type { ConsentAttemptId, ConsentWorkflowId } from "../../domain";
import type { ConsentAttemptRepository } from "../ports/consent-attempt-repository";
import type { ConsentWorkflowRepository } from "../ports/consent-workflow-repository";

export interface AdvanceToNextCandidateDependencies {
	consentAttemptRepository: ConsentAttemptRepository;
	consentWorkflowRepository: ConsentWorkflowRepository;
	requestConsentFromCandidate: (params: {
		attemptId: ConsentAttemptId;
	}) => Promise<void>;
	logger: Logger;
	clock: { now: () => Date };
}

export interface AdvanceToNextCandidateParams {
	workflowId: ConsentWorkflowId;
}

export function createAdvanceToNextCandidate(
	deps: AdvanceToNextCandidateDependencies,
) {
	return async function advanceToNextCandidate(
		params: AdvanceToNextCandidateParams,
	): Promise<void> {
		const nextAttempt = await deps.consentAttemptRepository.getNextQueued({
			workflowId: params.workflowId,
		});

		if (nextAttempt) {
			await deps.requestConsentFromCandidate({
				attemptId: nextAttempt.id,
			});
			deps.logger.info({
				event: "consent_workflow.advanced_to_next_candidate",
				details: {
					workflowId: params.workflowId,
					nextAttemptId: nextAttempt.id,
					position: nextAttempt.position,
				},
			});
		} else {
			await deps.consentWorkflowRepository.updateStatus({
				workflowId: params.workflowId,
				status: "queue_exhausted_admin_review",
				fields: { exhaustedAt: deps.clock.now() },
			});
			deps.logger.info({
				event: "consent_workflow.queue_exhausted",
				details: { workflowId: params.workflowId },
			});
		}
	};
}
