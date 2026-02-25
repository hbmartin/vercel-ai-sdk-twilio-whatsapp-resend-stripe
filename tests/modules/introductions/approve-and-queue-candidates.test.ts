import { describe, expect, it, vi } from "vitest";
import {
	type ApproveAndQueueCandidatesDependencies,
	createApproveAndQueueCandidates,
} from "@/modules/introductions/application/use-cases/approve-and-queue-candidates";
import {
	asConsentAttemptId,
	asConsentWorkflowId,
	asIntroductionRequestId,
	ConsentRequestRetryableBeforeSendError,
} from "@/modules/introductions/domain";
import { asUserId, DatabaseError } from "@/modules/kernel/domain";
import { parseUserRecord } from "@/modules/users/domain";

const NOW = new Date("2026-02-22T20:00:00Z");

const defaultRequestDetail = {
	request: {
		id: asIntroductionRequestId("req-1"),
		requesterUserId: asUserId("requester-1"),
		originalMessages: [{ text: "Need intro", channel: "chat" }],
		structuredCriteria: {},
		notes: null,
		createdAt: NOW,
		updatedAt: NOW,
	},
	requester: parseUserRecord({
		id: "00000000-0000-0000-0000-000000000001",
		kind: "internal",
		email: "requester@example.com",
		phone: "+13105550001",
		name: "Requester",
		status: "active",
		onboardingProfile: null,
		onboardingSummary: null,
	}),
	introsMade: 0,
};

function createDeps(
	overrides: Partial<ApproveAndQueueCandidatesDependencies> = {},
): ApproveAndQueueCandidatesDependencies {
	return {
		consentWorkflowRepository: {
			create: vi.fn().mockResolvedValue({
				id: asConsentWorkflowId("wf-1"),
				introductionRequestId: asIntroductionRequestId("req-1"),
				status: "queue_pending",
				createdAt: new Date(),
				updatedAt: new Date(),
				activeAttemptId: undefined,
				introductionId: undefined,
				requesterConnectionConfirmed: undefined,
				targetConnectionConfirmed: undefined,
				requesterFeedbackStatus: "pending",
				requesterFeedbackRating: undefined,
				requesterFeedbackText: undefined,
				targetFeedbackStatus: "pending",
				targetFeedbackRating: undefined,
				targetFeedbackText: undefined,
				followUpAttemptCount: 0,
				nextFollowUpAt: undefined,
				exhaustedAt: undefined,
				createdByAdminId: asUserId("admin-1"),
			}),
			getById: vi.fn(),
			getActiveForRequest: vi.fn().mockResolvedValue(undefined),
			getActiveForUser: vi.fn(),
			updateStatus: vi.fn(),
			updateParticipantFeedback: vi.fn(),
			updateConnectionConfirmation: vi.fn(),
			listDueForFollowUp: vi.fn(),
			listForAdmin: vi.fn(),
		},
		consentAttemptRepository: {
			createBatch: vi.fn().mockResolvedValue([
				{
					id: asConsentAttemptId("att-1"),
					workflowId: asConsentWorkflowId("wf-1"),
					candidateUserId: asUserId("cand-1"),
					position: 1,
					status: "queued",
					attemptVersion: 1,
					createdAt: new Date(),
					updatedAt: new Date(),
					followUpAttemptCount: 0,
				},
			]),
			getById: vi.fn(),
			getActiveForWorkflow: vi.fn(),
			getPendingForUser: vi.fn(),
			updateStatus: vi.fn(),
			countRecentForRecipient: vi.fn().mockResolvedValue(0),
			listByWorkflowId: vi.fn(),
			getNextQueued: vi.fn(),
			listExpiredWhatsApp: vi.fn(),
		},
		introductionRequestRepository: {
			create: vi.fn(),
			countOpenRequestsByRequester: vi.fn(),
			list: vi.fn(),
			getDetail: vi.fn().mockResolvedValue(defaultRequestDetail),
		},
		requestConsentFromCandidate: vi.fn(),
		logger: {
			info: vi.fn(),
			warn: vi.fn(),
			error: vi.fn(),
			debug: vi.fn(),
		} as never,
		clock: { now: () => NOW },
		...overrides,
	};
}

describe("approveAndQueueCandidates", () => {
	it("creates workflow and attempts for valid candidates", async () => {
		const deps = createDeps();
		const fn = createApproveAndQueueCandidates(deps);

		const result = await fn({
			requestId: asIntroductionRequestId("req-1"),
			candidates: [{ userId: asUserId("cand-1"), rank: 1, aiIntro: "Hello" }],
			adminUserId: asUserId("admin-1"),
		});

		expect(result).toEqual({
			outcome: "queued",
			workflowId: "wf-1",
		});
		expect(deps.introductionRequestRepository.getDetail).toHaveBeenCalledWith({
			requestId: "req-1",
		});
		expect(deps.consentWorkflowRepository.create).toHaveBeenCalledWith({
			introductionRequestId: "req-1",
			createdByAdminId: "admin-1",
		});
		expect(deps.consentAttemptRepository.createBatch).toHaveBeenCalled();
		expect(deps.requestConsentFromCandidate).toHaveBeenCalledWith({
			attemptId: "att-1",
		});
	});

	it("throws when introduction request does not exist", async () => {
		const deps = createDeps({
			introductionRequestRepository: {
				...createDeps().introductionRequestRepository,
				getDetail: vi.fn().mockResolvedValue(null),
			},
		});
		const fn = createApproveAndQueueCandidates(deps);

		await expect(
			fn({
				requestId: asIntroductionRequestId("req-missing"),
				candidates: [{ userId: asUserId("cand-1"), rank: 1 }],
				adminUserId: asUserId("admin-1"),
			}),
		).rejects.toMatchObject({ name: "IntroductionRequestNotFoundError" });
		expect(deps.consentWorkflowRepository.create).not.toHaveBeenCalled();
	});

	it("returns conflict when active workflow exists", async () => {
		const deps = createDeps({
			consentWorkflowRepository: {
				...createDeps().consentWorkflowRepository,
				getActiveForRequest: vi.fn().mockResolvedValue({
					id: asConsentWorkflowId("existing-wf"),
					status: "awaiting_candidate_response",
				}),
			},
		});
		const fn = createApproveAndQueueCandidates(deps);

		const result = await fn({
			requestId: asIntroductionRequestId("req-1"),
			candidates: [{ userId: asUserId("cand-1"), rank: 1 }],
			adminUserId: asUserId("admin-1"),
		});

		expect(result).toEqual({
			outcome: "conflict",
			requestId: "req-1",
		});
		expect(deps.consentWorkflowRepository.create).not.toHaveBeenCalled();
	});

	it("returns conflict when create races and hits unique non-terminal index", async () => {
		const deps = createDeps({
			consentWorkflowRepository: {
				...createDeps().consentWorkflowRepository,
				create: vi.fn().mockRejectedValue(
					new DatabaseError({
						operation: "create consent workflow",
						cause:
							'duplicate key value violates unique constraint "IntroductionConsentWorkflow_nonTerminal_request_unique"',
					}),
				),
			},
		});
		const fn = createApproveAndQueueCandidates(deps);

		const result = await fn({
			requestId: asIntroductionRequestId("req-1"),
			candidates: [{ userId: asUserId("cand-1"), rank: 1 }],
			adminUserId: asUserId("admin-1"),
		});

		expect(result).toEqual({
			outcome: "conflict",
			requestId: "req-1",
		});
	});

	it("returns rate_limited when candidates exceed weekly limit", async () => {
		const deps = createDeps({
			consentAttemptRepository: {
				...createDeps().consentAttemptRepository,
				countRecentForRecipient: vi.fn().mockResolvedValue(2),
			},
		});
		const fn = createApproveAndQueueCandidates(deps);

		const result = await fn({
			requestId: asIntroductionRequestId("req-1"),
			candidates: [{ userId: asUserId("cand-1"), rank: 1 }],
			adminUserId: asUserId("admin-1"),
		});

		expect(result).toEqual({
			outcome: "rate_limited",
			blockedCandidates: ["cand-1"],
		});
	});

	it("throws when candidate queue is empty", async () => {
		const deps = createDeps();
		const fn = createApproveAndQueueCandidates(deps);

		await expect(
			fn({
				requestId: asIntroductionRequestId("req-1"),
				candidates: [],
				adminUserId: asUserId("admin-1"),
			}),
		).rejects.toMatchObject({
			name: "CandidateQueueEmptyError",
		});
	});

	it("throws when more than 3 candidates provided", async () => {
		const deps = createDeps();
		const fn = createApproveAndQueueCandidates(deps);

		await expect(
			fn({
				requestId: asIntroductionRequestId("req-1"),
				candidates: [
					{ userId: asUserId("c-1"), rank: 1 },
					{ userId: asUserId("c-2"), rank: 2 },
					{ userId: asUserId("c-3"), rank: 3 },
					{ userId: asUserId("c-4"), rank: 1 as 1 | 2 | 3 },
				],
				adminUserId: asUserId("admin-1"),
			}),
		).rejects.toMatchObject({
			name: "CandidateQueueLimitExceededError",
		});
	});

	it("throws when candidate ranks are duplicated", async () => {
		const deps = createDeps();
		const fn = createApproveAndQueueCandidates(deps);

		await expect(
			fn({
				requestId: asIntroductionRequestId("req-1"),
				candidates: [
					{ userId: asUserId("cand-1"), rank: 1 },
					{ userId: asUserId("cand-2"), rank: 1 },
				],
				adminUserId: asUserId("admin-1"),
			}),
		).rejects.toMatchObject({
			name: "CandidateQueueInvalidOrderError",
		});
	});

	it("throws when candidate ranks do not start at 1", async () => {
		const deps = createDeps();
		const fn = createApproveAndQueueCandidates(deps);

		await expect(
			fn({
				requestId: asIntroductionRequestId("req-1"),
				candidates: [{ userId: asUserId("cand-1"), rank: 2 }],
				adminUserId: asUserId("admin-1"),
			}),
		).rejects.toMatchObject({
			name: "CandidateQueueInvalidOrderError",
		});
	});

	it("throws when same candidate appears more than once", async () => {
		const deps = createDeps();
		const fn = createApproveAndQueueCandidates(deps);

		await expect(
			fn({
				requestId: asIntroductionRequestId("req-1"),
				candidates: [
					{ userId: asUserId("cand-1"), rank: 1 },
					{ userId: asUserId("cand-1"), rank: 2 },
				],
				adminUserId: asUserId("admin-1"),
			}),
		).rejects.toMatchObject({
			name: "CandidateQueueDuplicateCandidateError",
		});
	});

	it("defers to next send window when outside window", async () => {
		// 3am PST = 11am UTC - outside window
		const deps = createDeps({
			clock: { now: () => new Date("2026-02-22T11:00:00Z") },
		});
		const fn = createApproveAndQueueCandidates(deps);

		const result = await fn({
			requestId: asIntroductionRequestId("req-1"),
			candidates: [{ userId: asUserId("cand-1"), rank: 1 }],
			adminUserId: asUserId("admin-1"),
		});

		expect(result.outcome).toBe("queued");
		expect(deps.requestConsentFromCandidate).not.toHaveBeenCalled();
		expect(deps.consentWorkflowRepository.updateStatus).toHaveBeenCalledWith(
			expect.objectContaining({
				status: "queue_pending",
				fields: expect.objectContaining({
					nextFollowUpAt: expect.any(Date),
				}),
			}),
		);
	});

	it("falls back to queue_pending only for retryable pre-send failures", async () => {
		const deps = createDeps({
			requestConsentFromCandidate: vi.fn().mockRejectedValue(
				new ConsentRequestRetryableBeforeSendError({
					attemptId: "att-1",
					cause: "temporary read failure",
				}),
			),
		});
		const fn = createApproveAndQueueCandidates(deps);

		const result = await fn({
			requestId: asIntroductionRequestId("req-1"),
			candidates: [{ userId: asUserId("cand-1"), rank: 1 }],
			adminUserId: asUserId("admin-1"),
		});

		expect(result).toEqual({
			outcome: "queued",
			workflowId: "wf-1",
		});
		expect(deps.consentWorkflowRepository.updateStatus).toHaveBeenCalledWith(
			expect.objectContaining({
				status: "queue_pending",
				fields: expect.objectContaining({
					activeAttemptId: "att-1",
					nextFollowUpAt: expect.any(Date),
				}),
			}),
		);
	});

	it("queues fallback for non-retryable failures when attempt remains queued", async () => {
		const postSendFailure = new DatabaseError({
			operation: "persist consent attempt after send",
			cause: "db write failed",
		});
		const deps = createDeps({
			requestConsentFromCandidate: vi.fn().mockRejectedValue(postSendFailure),
			consentAttemptRepository: {
				...createDeps().consentAttemptRepository,
				getById: vi.fn().mockResolvedValue({
					id: asConsentAttemptId("att-1"),
					workflowId: asConsentWorkflowId("wf-1"),
					candidateUserId: asUserId("cand-1"),
					position: 1,
					status: "queued",
					aiIntro: undefined,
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
					createdAt: new Date(),
					updatedAt: new Date(),
				}),
			},
		});
		const fn = createApproveAndQueueCandidates(deps);

		const result = await fn({
			requestId: asIntroductionRequestId("req-1"),
			candidates: [{ userId: asUserId("cand-1"), rank: 1 }],
			adminUserId: asUserId("admin-1"),
		});

		expect(result).toEqual({
			outcome: "queued",
			workflowId: "wf-1",
		});
		expect(deps.consentWorkflowRepository.updateStatus).toHaveBeenCalledWith(
			expect.objectContaining({
				status: "queue_pending",
				fields: expect.objectContaining({
					activeAttemptId: "att-1",
					nextFollowUpAt: expect.any(Date),
				}),
			}),
		);
	});

	it("logs fallbackScheduled only after queueing succeeds", async () => {
		const updateStatus = vi.fn().mockResolvedValue(undefined);
		const loggerError = vi.fn();
		const deps = createDeps({
			consentWorkflowRepository: {
				...createDeps().consentWorkflowRepository,
				updateStatus,
			},
			requestConsentFromCandidate: vi.fn().mockRejectedValue(
				new DatabaseError({
					operation: "persist consent attempt after send",
					cause: "db write failed",
				}),
			),
			logger: {
				...createDeps().logger,
				error: loggerError,
			} as never,
		});
		const fn = createApproveAndQueueCandidates(deps);

		await fn({
			requestId: asIntroductionRequestId("req-1"),
			candidates: [{ userId: asUserId("cand-1"), rank: 1 }],
			adminUserId: asUserId("admin-1"),
		});

		expect(updateStatus).toHaveBeenCalledTimes(1);
		expect(loggerError).toHaveBeenCalledWith(
			expect.objectContaining({
				details: expect.objectContaining({
					fallbackScheduled: true,
				}),
			}),
		);
		expect(updateStatus.mock.invocationCallOrder[0]).toBeLessThan(
			loggerError.mock.invocationCallOrder[0],
		);
	});

	it("logs send failure before rethrowing queue scheduling errors", async () => {
		const initialFailure = new DatabaseError({
			operation: "persist consent attempt after send",
			cause: "db write failed",
		});
		const queueSchedulingFailure = new DatabaseError({
			operation: "update consent workflow status",
			cause: "queue update failed",
		});
		const loggerError = vi.fn();
		const deps = createDeps({
			requestConsentFromCandidate: vi.fn().mockRejectedValue(initialFailure),
			consentAttemptRepository: {
				...createDeps().consentAttemptRepository,
				getById: vi.fn().mockResolvedValue({
					id: asConsentAttemptId("att-1"),
					workflowId: asConsentWorkflowId("wf-1"),
					candidateUserId: asUserId("cand-1"),
					position: 1,
					status: "queued",
					aiIntro: undefined,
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
			},
			consentWorkflowRepository: {
				...createDeps().consentWorkflowRepository,
				updateStatus: vi.fn().mockRejectedValue(queueSchedulingFailure),
			},
			logger: {
				...createDeps().logger,
				error: loggerError,
			} as never,
		});
		const fn = createApproveAndQueueCandidates(deps);

		await expect(
			fn({
				requestId: asIntroductionRequestId("req-1"),
				candidates: [{ userId: asUserId("cand-1"), rank: 1 }],
				adminUserId: asUserId("admin-1"),
			}),
		).rejects.toBe(queueSchedulingFailure);

		expect(loggerError).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "consent_workflow.initial_request_failed",
				error: initialFailure.message,
				details: expect.objectContaining({
					fallbackScheduled: true,
					queueSchedulingError: queueSchedulingFailure.message,
				}),
			}),
		);
	});

	it("does not queue fallback when non-retryable failure already progressed attempt state", async () => {
		const postSendFailure = new DatabaseError({
			operation: "persist consent attempt after send",
			cause: "db write failed",
		});
		const deps = createDeps({
			requestConsentFromCandidate: vi.fn().mockRejectedValue(postSendFailure),
			consentAttemptRepository: {
				...createDeps().consentAttemptRepository,
				getById: vi.fn().mockResolvedValue({
					id: asConsentAttemptId("att-1"),
					workflowId: asConsentWorkflowId("wf-1"),
					candidateUserId: asUserId("cand-1"),
					position: 1,
					status: "requested_whatsapp",
					aiIntro: undefined,
					editedIntro: undefined,
					requestedAt: new Date(),
					fallbackRequestedAt: undefined,
					respondedAt: undefined,
					timedOutAt: undefined,
					expiresAt: undefined,
					sourceChannel: "whatsapp",
					responseChannel: undefined,
					responseText: undefined,
					declineReason: undefined,
					followUpAttemptCount: 0,
					nextFollowUpAt: undefined,
					attemptVersion: 2,
					createdAt: new Date(),
					updatedAt: new Date(),
				}),
			},
		});
		const fn = createApproveAndQueueCandidates(deps);

		const result = await fn({
			requestId: asIntroductionRequestId("req-1"),
			candidates: [{ userId: asUserId("cand-1"), rank: 1 }],
			adminUserId: asUserId("admin-1"),
		});

		expect(result).toEqual({
			outcome: "queued",
			workflowId: "wf-1",
		});
		expect(deps.consentWorkflowRepository.updateStatus).not.toHaveBeenCalled();
	});
});
