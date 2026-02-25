import type { UserId } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import type { ConsentAttemptId, ConsentWorkflowId } from "../../domain";
import { isTerminalAttemptState } from "../../domain";
import type {
	ConsentAttemptRecord,
	ConsentAttemptRepository,
} from "../ports/consent-attempt-repository";
import type { ConsentWorkflowRepository } from "../ports/consent-workflow-repository";

export interface RecordConsentResponseDependencies {
	consentAttemptRepository: ConsentAttemptRepository;
	consentWorkflowRepository: ConsentWorkflowRepository;
	advanceToNextCandidate: (params: {
		workflowId: ConsentWorkflowId;
	}) => Promise<void>;
	sendIntroductionFromWorkflow: (params: {
		workflowId: ConsentWorkflowId;
		attemptId: ConsentAttemptId;
	}) => Promise<void>;
	logger: Logger;
	clock: { now: () => Date };
}

export interface RecordConsentResponseParams {
	candidateUserId: UserId;
	response: "accept" | "decline";
	declineReason?: "no" | "not_this_type" | undefined;
	responseChannel: string;
	responseText?: string | undefined;
}

export type RecordConsentResponseResult =
	| { outcome: "accepted" }
	| { outcome: "declined" }
	| { outcome: "already_resolved" }
	| { outcome: "not_found" };

async function acceptConsent(
	deps: RecordConsentResponseDependencies,
	attempt: ConsentAttemptRecord,
	params: RecordConsentResponseParams,
	now: Date,
): Promise<RecordConsentResponseResult> {
	await deps.consentAttemptRepository.updateStatus({
		attemptId: attempt.id,
		status: "consented",
		expectedVersion: attempt.attemptVersion,
		fields: {
			respondedAt: now,
			responseChannel: params.responseChannel,
			responseText: params.responseText,
		},
	});

	await deps.consentWorkflowRepository.updateStatus({
		workflowId: attempt.workflowId,
		status: "consent_obtained",
	});

	try {
		await deps.sendIntroductionFromWorkflow({
			workflowId: attempt.workflowId,
			attemptId: attempt.id,
		});
	} catch (error) {
		deps.logger.error({
			event: "consent_response.send_intro_failed",
			error: error instanceof Error ? error.message : String(error),
			exception: error instanceof Error ? error : undefined,
			details: { workflowId: attempt.workflowId, attemptId: attempt.id },
		});
	}

	deps.logger.info({
		event: "consent_response.accepted",
		details: {
			attemptId: attempt.id,
			workflowId: attempt.workflowId,
			candidateUserId: params.candidateUserId,
		},
	});

	return { outcome: "accepted" };
}

async function declineConsent(
	deps: RecordConsentResponseDependencies,
	attempt: ConsentAttemptRecord,
	params: RecordConsentResponseParams,
	now: Date,
): Promise<RecordConsentResponseResult> {
	const declineStatus =
		params.declineReason === "not_this_type"
			? ("declined_not_this_type" as const)
			: ("declined_no" as const);

	await deps.consentAttemptRepository.updateStatus({
		attemptId: attempt.id,
		status: declineStatus,
		expectedVersion: attempt.attemptVersion,
		fields: {
			respondedAt: now,
			responseChannel: params.responseChannel,
			responseText: params.responseText,
			declineReason: params.declineReason ?? "no",
		},
	});

	await deps.advanceToNextCandidate({ workflowId: attempt.workflowId });

	deps.logger.info({
		event: "consent_response.declined",
		details: {
			attemptId: attempt.id,
			workflowId: attempt.workflowId,
			candidateUserId: params.candidateUserId,
			declineReason: params.declineReason ?? "no",
		},
	});

	return { outcome: "declined" };
}

export function createRecordConsentResponse(
	deps: RecordConsentResponseDependencies,
) {
	return async function recordConsentResponse(
		params: RecordConsentResponseParams,
	): Promise<RecordConsentResponseResult> {
		const now = deps.clock.now();
		const attempt = await deps.consentAttemptRepository.getPendingForUser({
			candidateUserId: params.candidateUserId,
		});

		if (!attempt) {
			return { outcome: "not_found" };
		}

		if (isTerminalAttemptState(attempt.status)) {
			return { outcome: "already_resolved" };
		}

		if (params.response === "accept") {
			return acceptConsent(deps, attempt, params, now);
		}

		return declineConsent(deps, attempt, params, now);
	};
}
