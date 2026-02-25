import { describe, expect, it, vi } from "vitest";
import {
	createRequestConsentFromCandidate,
	type RequestConsentFromCandidateDependencies,
} from "@/modules/introductions/application/use-cases/request-consent-from-candidate";
import {
	asConsentAttemptId,
	asConsentWorkflowId,
} from "@/modules/introductions/domain";
import { asUserId, DatabaseError } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";

const NOW = new Date("2026-02-22T20:00:00Z");

function createLogger(): Logger {
	return {
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
		debug: vi.fn(),
	};
}

function createDeps(
	overrides: Partial<RequestConsentFromCandidateDependencies> = {},
): RequestConsentFromCandidateDependencies {
	return {
		consentAttemptRepository: {
			createBatch: vi.fn(),
			getById: vi.fn().mockResolvedValue({
				id: asConsentAttemptId("att-1"),
				workflowId: asConsentWorkflowId("wf-1"),
				candidateUserId: asUserId("cand-1"),
				position: 1,
				status: "queued",
				aiIntro: "AI intro",
				editedIntro: undefined,
				requestedAt: undefined,
				fallbackRequestedAt: undefined,
				respondedAt: undefined,
				timedOutAt: undefined,
				expiresAt: undefined,
				sourceChannel: undefined,
				responseChannel: undefined,
				responseText: undefined,
				declineReason: undefined,
				followUpAttemptCount: 0,
				nextFollowUpAt: undefined,
				attemptVersion: 1,
				createdAt: NOW,
				updatedAt: NOW,
			}),
			getActiveForWorkflow: vi.fn(),
			getPendingForUser: vi.fn(),
			updateStatus: vi.fn(),
			countRecentForRecipient: vi.fn(),
			listByWorkflowId: vi.fn(),
			getNextQueued: vi.fn(),
			listExpiredWhatsApp: vi.fn(),
		},
		consentWorkflowRepository: {
			create: vi.fn(),
			getById: vi.fn(),
			getActiveForRequest: vi.fn(),
			getActiveForUser: vi.fn(),
			updateStatus: vi.fn(),
			updateParticipantFeedback: vi.fn(),
			updateConnectionConfirmation: vi.fn(),
			listDueForFollowUp: vi.fn(),
			listForAdmin: vi.fn(),
		},
		templateConfigurationRepository: {
			getByActionKey: vi.fn().mockResolvedValue({
				id: "tmpl-1",
				actionKey: "intro_consent_request",
				contentSid: "HX1",
				description: undefined,
				createdAt: NOW,
				updatedAt: NOW,
			}),
			upsert: vi.fn(),
		},
		sendConsentTemplate: vi.fn().mockResolvedValue(undefined),
		logger: createLogger(),
		clock: { now: () => NOW },
		...overrides,
	};
}

describe("requestConsentFromCandidate", () => {
	it("sends the consent template and persists requested state", async () => {
		const deps = createDeps();
		const requestConsentFromCandidate = createRequestConsentFromCandidate(deps);

		await requestConsentFromCandidate({
			attemptId: asConsentAttemptId("att-1"),
		});

		expect(deps.sendConsentTemplate).toHaveBeenCalledWith({
			candidateUserId: "cand-1",
			contentSid: "HX1",
			teaserText: "AI intro",
		});
		expect(deps.consentAttemptRepository.updateStatus).toHaveBeenCalledWith(
			expect.objectContaining({
				status: "requested_whatsapp",
				attemptId: "att-1",
			}),
		);
		expect(deps.consentWorkflowRepository.updateStatus).toHaveBeenCalledWith(
			expect.objectContaining({
				workflowId: "wf-1",
				status: "awaiting_candidate_response",
			}),
		);
	});

	it("returns early when the consent attempt is not found", async () => {
		const deps = createDeps({
			consentAttemptRepository: {
				...createDeps().consentAttemptRepository,
				getById: vi.fn().mockResolvedValue(undefined),
			},
		});
		const requestConsentFromCandidate = createRequestConsentFromCandidate(deps);

		await requestConsentFromCandidate({
			attemptId: asConsentAttemptId("missing"),
		});

		expect(deps.sendConsentTemplate).not.toHaveBeenCalled();
		expect(deps.logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({ event: "consent_attempt.request.not_found" }),
		);
	});

	it("wraps attempt lookup failures as retryable-before-send", async () => {
		const deps = createDeps({
			consentAttemptRepository: {
				...createDeps().consentAttemptRepository,
				getById: vi.fn().mockRejectedValue(
					new DatabaseError({
						operation: "load consent attempt",
						cause: "db down",
					}),
				),
			},
		});
		const requestConsentFromCandidate = createRequestConsentFromCandidate(deps);

		await expect(
			requestConsentFromCandidate({ attemptId: asConsentAttemptId("att-1") }),
		).rejects.toMatchObject({
			name: "ConsentRequestRetryableBeforeSendError",
			code: "introductions.consent_request_retryable_before_send",
			details: { attemptId: "att-1" },
		});
	});

	it("does not wrap post-send persistence failures", async () => {
		const postSendFailure = new DatabaseError({
			operation: "persist requested_whatsapp",
			cause: "write conflict",
		});
		const deps = createDeps({
			consentAttemptRepository: {
				...createDeps().consentAttemptRepository,
				updateStatus: vi.fn().mockRejectedValue(postSendFailure),
			},
		});
		const requestConsentFromCandidate = createRequestConsentFromCandidate(deps);

		await expect(
			requestConsentFromCandidate({ attemptId: asConsentAttemptId("att-1") }),
		).rejects.toBe(postSendFailure);
		expect(deps.sendConsentTemplate).toHaveBeenCalledWith({
			candidateUserId: "cand-1",
			contentSid: "HX1",
			teaserText: "AI intro",
		});
	});

	it("compensates and wraps when queue scheduling writes diverge", async () => {
		const deps = createDeps({
			clock: { now: () => new Date("2026-02-22T11:00:00Z") },
			consentWorkflowRepository: {
				...createDeps().consentWorkflowRepository,
				updateStatus: vi.fn().mockRejectedValue(
					new DatabaseError({
						operation: "queue workflow for next window",
						cause: "write failed",
					}),
				),
			},
		});
		const requestConsentFromCandidate = createRequestConsentFromCandidate(deps);

		await expect(
			requestConsentFromCandidate({ attemptId: asConsentAttemptId("att-1") }),
		).rejects.toMatchObject({
			name: "ConsentRequestRetryableBeforeSendError",
			code: "introductions.consent_request_retryable_before_send",
			details: { attemptId: "att-1" },
		});

		expect(deps.consentAttemptRepository.updateStatus).toHaveBeenNthCalledWith(
			1,
			expect.objectContaining({
				attemptId: "att-1",
				status: "queued",
				expectedVersion: 1,
			}),
		);
		expect(deps.consentAttemptRepository.updateStatus).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({
				attemptId: "att-1",
				status: "queued",
				expectedVersion: 2,
			}),
		);
	});

	it("preserves original workflow failure when compensation update fails", async () => {
		const workflowWriteFailure = new DatabaseError({
			operation: "queue workflow for next window",
			cause: "workflow write failed",
		});
		const compensationFailure = new DatabaseError({
			operation: "compensate queued attempt",
			cause: "attempt restore failed",
		});
		const updateStatus = vi
			.fn()
			.mockResolvedValueOnce(undefined)
			.mockRejectedValueOnce(compensationFailure);
		const deps = createDeps({
			clock: { now: () => new Date("2026-02-22T11:00:00Z") },
			consentAttemptRepository: {
				...createDeps().consentAttemptRepository,
				updateStatus,
			},
			consentWorkflowRepository: {
				...createDeps().consentWorkflowRepository,
				updateStatus: vi.fn().mockRejectedValue(workflowWriteFailure),
			},
		});
		const requestConsentFromCandidate = createRequestConsentFromCandidate(deps);

		await expect(
			requestConsentFromCandidate({ attemptId: asConsentAttemptId("att-1") }),
		).rejects.toMatchObject({
			name: "ConsentRequestRetryableBeforeSendError",
			code: "introductions.consent_request_retryable_before_send",
			details: { attemptId: "att-1" },
			cause: workflowWriteFailure,
		});

		expect(deps.logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "consent_attempt.compensation_failed",
				details: { attemptId: "att-1" },
			}),
		);
		expect(updateStatus).toHaveBeenCalledTimes(2);
	});
});
