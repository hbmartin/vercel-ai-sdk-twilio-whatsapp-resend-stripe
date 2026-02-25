import type { UserId } from "@/modules/kernel/domain";
import { asIntroductionRequestId } from "../../domain";
import type { ConsentAttemptRepository } from "../ports/consent-attempt-repository";
import type { ConsentWorkflowRepository } from "../ports/consent-workflow-repository";
import type { IntroductionRequestRepository } from "../ports/introduction-request-repository";

export interface CheckConsentWorkflowStatusDependencies {
	introductionRequestRepository: IntroductionRequestRepository;
	consentWorkflowRepository: ConsentWorkflowRepository;
	consentAttemptRepository: ConsentAttemptRepository;
}

export interface CheckConsentWorkflowStatusResult {
	outcome: "found" | "no_workflow" | "not_found";
	workflowStatus?: string | undefined;
	candidatePosition?: number | undefined;
	totalCandidates?: number | undefined;
}

export function createCheckConsentWorkflowStatus(
	deps: CheckConsentWorkflowStatusDependencies,
) {
	return async function checkConsentWorkflowStatus(params: {
		userId: UserId;
		requestId: string;
	}): Promise<CheckConsentWorkflowStatusResult> {
		const requestId = asIntroductionRequestId(params.requestId);
		const detail = await deps.introductionRequestRepository.getDetail({
			requestId,
		});
		if (!detail || detail.request.requesterUserId !== params.userId) {
			return { outcome: "not_found" };
		}

		const workflow = await deps.consentWorkflowRepository.getActiveForRequest({
			requestId,
		});
		if (!workflow) {
			return { outcome: "no_workflow" };
		}

		const attempts = await deps.consentAttemptRepository.listByWorkflowId({
			workflowId: workflow.id,
		});
		const activeIndex = attempts.findIndex(
			(a) => a.id === workflow.activeAttemptId,
		);

		return {
			outcome: "found",
			workflowStatus: workflow.status,
			candidatePosition: activeIndex >= 0 ? activeIndex + 1 : undefined,
			totalCandidates: attempts.length,
		};
	};
}
