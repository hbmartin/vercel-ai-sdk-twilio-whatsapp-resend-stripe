import type { Logger } from "@/modules/kernel/observability";
import {
	CONSENT_WHATSAPP_TIMEOUT_HOURS,
	type ConsentAttemptId,
	ConsentRequestRetryableBeforeSendError,
	isWithinSendWindow,
	nextSendWindowStart,
} from "../../domain";
import type {
	ConsentAttemptRecord,
	ConsentAttemptRepository,
} from "../ports/consent-attempt-repository";
import type { ConsentWorkflowRepository } from "../ports/consent-workflow-repository";
import type {
	TemplateConfigRecord,
	TemplateConfigurationRepository,
} from "../ports/template-configuration-repository";

export type SendConsentTemplateFn = (params: {
	candidateUserId: string;
	contentSid: string;
	teaserText: string;
}) => Promise<void>;

export interface RequestConsentFromCandidateDependencies {
	consentAttemptRepository: ConsentAttemptRepository;
	consentWorkflowRepository: ConsentWorkflowRepository;
	templateConfigurationRepository: TemplateConfigurationRepository;
	sendConsentTemplate: SendConsentTemplateFn;
	logger: Logger;
	clock: { now: () => Date };
}

export interface RequestConsentFromCandidateParams {
	attemptId: ConsentAttemptId;
}

function createRetryableBeforeSendError(params: {
	attemptId: ConsentAttemptId;
	cause: unknown;
}): ConsentRequestRetryableBeforeSendError {
	return new ConsentRequestRetryableBeforeSendError({
		attemptId: params.attemptId,
		cause: params.cause,
	});
}

async function loadAttemptForDispatch(
	deps: RequestConsentFromCandidateDependencies,
	attemptId: ConsentAttemptId,
): Promise<ConsentAttemptRecord | undefined> {
	try {
		return await deps.consentAttemptRepository.getById({ attemptId });
	} catch (cause) {
		throw createRetryableBeforeSendError({ attemptId, cause });
	}
}

async function loadConsentTemplateConfig(
	deps: RequestConsentFromCandidateDependencies,
	attemptId: ConsentAttemptId,
): Promise<TemplateConfigRecord | undefined> {
	try {
		return await deps.templateConfigurationRepository.getByActionKey({
			actionKey: "intro_consent_request",
		});
	} catch (cause) {
		throw createRetryableBeforeSendError({ attemptId, cause });
	}
}

async function queueAttemptForNextWindow(
	deps: RequestConsentFromCandidateDependencies,
	attempt: ConsentAttemptRecord,
	now: Date,
): Promise<void> {
	const nextWindow = nextSendWindowStart(now);
	await deps.consentAttemptRepository.updateStatus({
		attemptId: attempt.id,
		status: "queued",
		expectedVersion: attempt.attemptVersion,
		fields: { nextFollowUpAt: nextWindow },
	});

	try {
		await deps.consentWorkflowRepository.updateStatus({
			workflowId: attempt.workflowId,
			status: "queue_pending",
			fields: {
				nextFollowUpAt: nextWindow,
				activeAttemptId: attempt.id,
			},
		});
	} catch (cause) {
		// Best-effort compensation keeps attempt/workflow states aligned when workflow write fails.
		try {
			await deps.consentAttemptRepository.updateStatus({
				attemptId: attempt.id,
				status: attempt.status,
				expectedVersion: attempt.attemptVersion + 1,
				fields: { nextFollowUpAt: attempt.nextFollowUpAt },
			});
		} catch (compensationError) {
			deps.logger.error({
				event: "consent_attempt.compensation_failed",
				error:
					compensationError instanceof Error
						? compensationError.message
						: String(compensationError),
				exception:
					compensationError instanceof Error ? compensationError : undefined,
				details: { attemptId: attempt.id },
			});
		}
		throw createRetryableBeforeSendError({ attemptId: attempt.id, cause });
	}
}

async function markRequestedWhatsApp(
	deps: RequestConsentFromCandidateDependencies,
	attempt: ConsentAttemptRecord,
	now: Date,
): Promise<void> {
	const expiresAt = new Date(
		now.getTime() + CONSENT_WHATSAPP_TIMEOUT_HOURS * 60 * 60 * 1000,
	);

	await deps.consentAttemptRepository.updateStatus({
		attemptId: attempt.id,
		status: "requested_whatsapp",
		expectedVersion: attempt.attemptVersion,
		fields: {
			requestedAt: now,
			expiresAt,
			sourceChannel: "whatsapp",
		},
	});

	await deps.consentWorkflowRepository.updateStatus({
		workflowId: attempt.workflowId,
		status: "awaiting_candidate_response",
		fields: { activeAttemptId: attempt.id },
	});
}

export function createRequestConsentFromCandidate(
	deps: RequestConsentFromCandidateDependencies,
) {
	return async function requestConsentFromCandidate(
		params: RequestConsentFromCandidateParams,
	): Promise<void> {
		const now = deps.clock.now();
		const attempt = await loadAttemptForDispatch(deps, params.attemptId);
		if (!attempt) {
			deps.logger.warn({
				event: "consent_attempt.request.not_found",
				details: { attemptId: params.attemptId },
			});
			return;
		}

		if (!isWithinSendWindow(now)) {
			await queueAttemptForNextWindow(deps, attempt, now);
			return;
		}

		const templateConfig = await loadConsentTemplateConfig(deps, attempt.id);
		if (!templateConfig) {
			deps.logger.error({
				event: "consent_attempt.request.template_not_configured",
				details: { actionKey: "intro_consent_request" },
			});
			return;
		}

		const teaserText = attempt.editedIntro ?? attempt.aiIntro ?? "";
		await deps.sendConsentTemplate({
			candidateUserId: attempt.candidateUserId,
			contentSid: templateConfig.contentSid,
			teaserText,
		});

		await markRequestedWhatsApp(deps, attempt, now);

		deps.logger.info({
			event: "consent_attempt.requested",
			details: {
				attemptId: attempt.id,
				workflowId: attempt.workflowId,
				candidateUserId: attempt.candidateUserId,
				channel: "whatsapp",
			},
		});
	};
}
