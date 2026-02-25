import type { UserId } from "@/modules/kernel/domain";
import type { WorkflowState } from "../../domain";
import type { ConsentAttemptRepository } from "../ports/consent-attempt-repository";
import type { ConsentWorkflowRepository } from "../ports/consent-workflow-repository";
import type { PendingInteractionStage } from "./create-consent-button-interceptor";

function toInteractionStage(status: WorkflowState): PendingInteractionStage {
	switch (status) {
		case "awaiting_candidate_response":
		case "awaiting_connection_confirmation":
		case "awaiting_feedback":
			return status;
		default:
			return "none";
	}
}

export interface GetPendingInteractionStageDependencies {
	consentWorkflowRepository: ConsentWorkflowRepository;
	consentAttemptRepository: ConsentAttemptRepository;
}

export function createGetPendingInteractionStage(
	deps: GetPendingInteractionStageDependencies,
) {
	return async function getPendingInteractionStage(params: {
		userId: UserId;
	}): Promise<PendingInteractionStage> {
		const workflow = await deps.consentWorkflowRepository.getActiveForUser({
			userId: params.userId,
		});
		if (!workflow) {
			// Also check if the user is a candidate with a pending consent attempt
			const pending = await deps.consentAttemptRepository.getPendingForUser({
				candidateUserId: params.userId,
			});
			if (pending) {
				return "awaiting_candidate_response";
			}
			return "none";
		}

		return toInteractionStage(workflow.status);
	};
}
