import { describe, expect, it, vi } from "vitest";
import type { ConsentAttemptRecord } from "@/modules/introductions/application/ports/consent-attempt-repository";
import {
	createRecordConsentResponse,
	type RecordConsentResponseDependencies,
} from "@/modules/introductions/application/use-cases/record-consent-response";
import {
	asConsentAttemptId,
	asConsentWorkflowId,
} from "@/modules/introductions/domain";
import { asUserId } from "@/modules/kernel/domain";

function createMockAttempt(
	overrides: Partial<ConsentAttemptRecord> = {},
): ConsentAttemptRecord {
	return {
		id: asConsentAttemptId("attempt-1"),
		workflowId: asConsentWorkflowId("wf-1"),
		candidateUserId: asUserId("candidate-user"),
		position: 1,
		status: "requested_whatsapp",
		aiIntro: undefined,
		editedIntro: undefined,
		requestedAt: new Date(),
		fallbackRequestedAt: undefined,
		respondedAt: undefined,
		timedOutAt: undefined,
		expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
		sourceChannel: "whatsapp",
		responseChannel: undefined,
		responseText: undefined,
		declineReason: undefined,
		followUpAttemptCount: 0,
		nextFollowUpAt: undefined,
		attemptVersion: 1,
		createdAt: new Date(),
		updatedAt: new Date(),
		...overrides,
	};
}

function createDeps(
	overrides: Partial<RecordConsentResponseDependencies> = {},
): RecordConsentResponseDependencies {
	return {
		consentAttemptRepository: {
			createBatch: vi.fn(),
			getById: vi.fn(),
			getActiveForWorkflow: vi.fn(),
			getPendingForUser: vi.fn().mockResolvedValue(createMockAttempt()),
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
		advanceToNextCandidate: vi.fn(),
		sendIntroductionFromWorkflow: vi.fn(),
		logger: {
			info: vi.fn(),
			warn: vi.fn(),
			error: vi.fn(),
			debug: vi.fn(),
		} as never,
		clock: { now: () => new Date("2026-02-22T20:00:00Z") },
		...overrides,
	};
}

describe("recordConsentResponse", () => {
	it("returns not_found when no pending attempt exists", async () => {
		const deps = createDeps({
			consentAttemptRepository: {
				...createDeps().consentAttemptRepository,
				getPendingForUser: vi.fn().mockResolvedValue(undefined),
			},
		});
		const fn = createRecordConsentResponse(deps);

		const result = await fn({
			candidateUserId: asUserId("candidate-user"),
			response: "accept",
			responseChannel: "whatsapp",
		});

		expect(result).toEqual({ outcome: "not_found" });
	});

	it("returns already_resolved when attempt is terminal", async () => {
		const deps = createDeps({
			consentAttemptRepository: {
				...createDeps().consentAttemptRepository,
				getPendingForUser: vi
					.fn()
					.mockResolvedValue(createMockAttempt({ status: "consented" })),
			},
		});
		const fn = createRecordConsentResponse(deps);

		const result = await fn({
			candidateUserId: asUserId("candidate-user"),
			response: "accept",
			responseChannel: "whatsapp",
		});

		expect(result).toEqual({ outcome: "already_resolved" });
	});

	it("accepts consent and triggers introduction", async () => {
		const deps = createDeps();
		const fn = createRecordConsentResponse(deps);

		const result = await fn({
			candidateUserId: asUserId("candidate-user"),
			response: "accept",
			responseChannel: "whatsapp",
			responseText: "Sounds great!",
		});

		expect(result).toEqual({ outcome: "accepted" });
		expect(deps.consentAttemptRepository.updateStatus).toHaveBeenCalledWith(
			expect.objectContaining({
				status: "consented",
				fields: expect.objectContaining({
					responseChannel: "whatsapp",
					responseText: "Sounds great!",
				}),
			}),
		);
		expect(deps.consentWorkflowRepository.updateStatus).toHaveBeenCalledWith(
			expect.objectContaining({ status: "consent_obtained" }),
		);
		expect(deps.sendIntroductionFromWorkflow).toHaveBeenCalledWith({
			workflowId: "wf-1",
			attemptId: "attempt-1",
		});
	});

	it("declines with no reason and advances to next candidate", async () => {
		const deps = createDeps();
		const fn = createRecordConsentResponse(deps);

		const result = await fn({
			candidateUserId: asUserId("candidate-user"),
			response: "decline",
			declineReason: "no",
			responseChannel: "whatsapp",
		});

		expect(result).toEqual({ outcome: "declined" });
		expect(deps.consentAttemptRepository.updateStatus).toHaveBeenCalledWith(
			expect.objectContaining({
				status: "declined_no",
				fields: expect.objectContaining({ declineReason: "no" }),
			}),
		);
		expect(deps.advanceToNextCandidate).toHaveBeenCalledWith({
			workflowId: "wf-1",
		});
	});

	it("declines with not_this_type reason", async () => {
		const deps = createDeps();
		const fn = createRecordConsentResponse(deps);

		const result = await fn({
			candidateUserId: asUserId("candidate-user"),
			response: "decline",
			declineReason: "not_this_type",
			responseChannel: "whatsapp",
		});

		expect(result).toEqual({ outcome: "declined" });
		expect(deps.consentAttemptRepository.updateStatus).toHaveBeenCalledWith(
			expect.objectContaining({
				status: "declined_not_this_type",
			}),
		);
	});

	it("defaults decline reason to no when not provided", async () => {
		const deps = createDeps();
		const fn = createRecordConsentResponse(deps);

		await fn({
			candidateUserId: asUserId("candidate-user"),
			response: "decline",
			responseChannel: "whatsapp",
		});

		expect(deps.consentAttemptRepository.updateStatus).toHaveBeenCalledWith(
			expect.objectContaining({
				status: "declined_no",
				fields: expect.objectContaining({ declineReason: "no" }),
			}),
		);
	});
});
