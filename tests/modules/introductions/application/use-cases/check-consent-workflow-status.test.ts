import { describe, expect, it, vi } from "vitest";
import type { ConsentAttemptRepository } from "@/modules/introductions/application/ports/consent-attempt-repository";
import type { ConsentWorkflowRepository } from "@/modules/introductions/application/ports/consent-workflow-repository";
import type { IntroductionRequestRepository } from "@/modules/introductions/application/ports/introduction-request-repository";
import { createCheckConsentWorkflowStatus } from "@/modules/introductions/application/use-cases/check-consent-workflow-status";
import {
	asConsentAttemptId,
	asConsentWorkflowId,
	asIntroductionRequestId,
} from "@/modules/introductions/domain";
import { asUserId } from "@/modules/kernel/domain";

const userId = asUserId("user-1");
const otherUserId = asUserId("user-2");
const requestId = asIntroductionRequestId("req-1");
const workflowId = asConsentWorkflowId("wf-1");
const attemptId1 = asConsentAttemptId("att-1");
const attemptId2 = asConsentAttemptId("att-2");

function createMocks() {
	const introductionRequestRepository = {
		getDetail: vi.fn(),
		list: vi.fn(),
		create: vi.fn(),
		countOpenRequestsByRequester: vi.fn(),
	} satisfies IntroductionRequestRepository;

	const consentWorkflowRepository = {
		getActiveForRequest: vi.fn(),
		create: vi.fn(),
		getById: vi.fn(),
		getActiveForUser: vi.fn(),
		updateStatus: vi.fn(),
		updateParticipantFeedback: vi.fn(),
		updateConnectionConfirmation: vi.fn(),
		listDueForFollowUp: vi.fn(),
		listForAdmin: vi.fn(),
	} satisfies ConsentWorkflowRepository;

	const consentAttemptRepository = {
		listByWorkflowId: vi.fn(),
		create: vi.fn(),
		getById: vi.fn(),
		getActiveForUser: vi.fn(),
		updateStatus: vi.fn(),
		countRecentForRecipient: vi.fn(),
	} satisfies ConsentAttemptRepository;

	return {
		introductionRequestRepository,
		consentWorkflowRepository,
		consentAttemptRepository,
	};
}

describe("checkConsentWorkflowStatus", () => {
	it("returns not_found when request does not exist", async () => {
		const mocks = createMocks();
		mocks.introductionRequestRepository.getDetail.mockResolvedValue(null);

		const check = createCheckConsentWorkflowStatus(mocks);
		const result = await check({ userId, requestId: "req-1" });

		expect(result.outcome).toBe("not_found");
	});

	it("returns not_found when request belongs to another user", async () => {
		const mocks = createMocks();
		mocks.introductionRequestRepository.getDetail.mockResolvedValue({
			request: {
				id: requestId,
				requesterUserId: otherUserId,
				originalMessages: [],
				structuredCriteria: {},
				notes: null,
				createdAt: new Date(),
				updatedAt: new Date(),
			},
			requester: { id: otherUserId } as never,
			introsMade: 0,
		});

		const check = createCheckConsentWorkflowStatus(mocks);
		const result = await check({ userId, requestId: "req-1" });

		expect(result.outcome).toBe("not_found");
	});

	it("returns no_workflow when no active workflow exists", async () => {
		const mocks = createMocks();
		mocks.introductionRequestRepository.getDetail.mockResolvedValue({
			request: {
				id: requestId,
				requesterUserId: userId,
				originalMessages: [],
				structuredCriteria: {},
				notes: null,
				createdAt: new Date(),
				updatedAt: new Date(),
			},
			requester: { id: userId } as never,
			introsMade: 0,
		});
		mocks.consentWorkflowRepository.getActiveForRequest.mockResolvedValue(
			undefined,
		);

		const check = createCheckConsentWorkflowStatus(mocks);
		const result = await check({ userId, requestId: "req-1" });

		expect(result.outcome).toBe("no_workflow");
	});

	it("returns found with position and total when workflow exists", async () => {
		const mocks = createMocks();
		mocks.introductionRequestRepository.getDetail.mockResolvedValue({
			request: {
				id: requestId,
				requesterUserId: userId,
				originalMessages: [],
				structuredCriteria: {},
				notes: null,
				createdAt: new Date(),
				updatedAt: new Date(),
			},
			requester: { id: userId } as never,
			introsMade: 0,
		});
		mocks.consentWorkflowRepository.getActiveForRequest.mockResolvedValue({
			id: workflowId,
			status: "awaiting_consent",
			activeAttemptId: attemptId2,
		});
		mocks.consentAttemptRepository.listByWorkflowId.mockResolvedValue([
			{ id: attemptId1 },
			{ id: attemptId2 },
		]);

		const check = createCheckConsentWorkflowStatus(mocks);
		const result = await check({ userId, requestId: "req-1" });

		expect(result).toEqual({
			outcome: "found",
			workflowStatus: "awaiting_consent",
			candidatePosition: 2,
			totalCandidates: 2,
		});
	});
});
