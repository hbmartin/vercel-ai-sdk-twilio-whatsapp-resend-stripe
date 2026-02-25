import { describe, expect, it, vi } from "vitest";
import type { ConsentWorkflowRepository } from "@/modules/introductions/application/ports/consent-workflow-repository";
import type { IntroductionRequestRepository } from "@/modules/introductions/application/ports/introduction-request-repository";
import { createLookupIntroRequestsForUser } from "@/modules/introductions/application/use-cases/lookup-intro-requests-for-user";
import { asIntroductionRequestId } from "@/modules/introductions/domain";
import { asUserId } from "@/modules/kernel/domain";

const userId = asUserId("user-1");
const requestId = asIntroductionRequestId("req-1");

function createMocks() {
	const introductionRequestRepository = {
		list: vi.fn(),
		create: vi.fn(),
		countOpenRequestsByRequester: vi.fn(),
		getDetail: vi.fn(),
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

	return { introductionRequestRepository, consentWorkflowRepository };
}

describe("lookupIntroRequestsForUser", () => {
	it("returns requests belonging to the user with workflow status", async () => {
		const mocks = createMocks();
		mocks.introductionRequestRepository.list.mockResolvedValue([
			{
				id: requestId,
				requesterUserId: userId,
				requesterName: "Alice",
				requestSummary: "Looking for a designer",
				introsMade: 1,
				createdAt: new Date("2024-01-15"),
			},
		]);
		mocks.consentWorkflowRepository.getActiveForRequest.mockResolvedValue({
			status: "awaiting_consent",
		});

		const lookup = createLookupIntroRequestsForUser(mocks);
		const result = await lookup({ userId });

		expect(mocks.introductionRequestRepository.list).toHaveBeenCalledWith({
			openOnly: false,
			requesterUserId: userId,
		});
		expect(result.requests).toHaveLength(1);
		expect(result.requests[0]).toEqual({
			requestId: "req-1",
			summary: "Looking for a designer",
			introsMade: 1,
			createdAt: "2024-01-15T00:00:00.000Z",
			workflowStatus: "awaiting_consent",
		});
	});

	it("passes requesterUserId to repository for SQL-level filtering", async () => {
		const mocks = createMocks();
		mocks.introductionRequestRepository.list.mockResolvedValue([]);

		const lookup = createLookupIntroRequestsForUser(mocks);
		await lookup({ userId });

		expect(mocks.introductionRequestRepository.list).toHaveBeenCalledWith({
			openOnly: false,
			requesterUserId: userId,
		});
	});

	it("looks up workflows in batches larger than batch size", async () => {
		const mocks = createMocks();
		mocks.introductionRequestRepository.list.mockResolvedValue(
			Array.from({ length: 11 }, (_, index) => ({
				id: asIntroductionRequestId(`req-${index + 1}`),
				requesterUserId: userId,
				requesterName: "Alice",
				requestSummary: `Summary ${index + 1}`,
				introsMade: index,
				createdAt: new Date("2024-01-15"),
			})),
		);
		mocks.consentWorkflowRepository.getActiveForRequest.mockResolvedValue(
			undefined,
		);

		const lookup = createLookupIntroRequestsForUser(mocks);
		const result = await lookup({ userId });

		expect(result.requests).toHaveLength(11);
		expect(
			mocks.consentWorkflowRepository.getActiveForRequest,
		).toHaveBeenCalledTimes(11);
		expect(result.requests[10]).toMatchObject({
			requestId: "req-11",
			summary: "Summary 11",
		});
	});

	it("returns undefined workflowStatus when no active workflow exists", async () => {
		const mocks = createMocks();
		mocks.introductionRequestRepository.list.mockResolvedValue([
			{
				id: requestId,
				requesterUserId: userId,
				requesterName: "Alice",
				requestSummary: "Looking for a mentor",
				introsMade: 0,
				createdAt: new Date("2024-02-01"),
			},
		]);
		mocks.consentWorkflowRepository.getActiveForRequest.mockResolvedValue(
			undefined,
		);

		const lookup = createLookupIntroRequestsForUser(mocks);
		const result = await lookup({ userId });

		expect(result.requests).toHaveLength(1);
		expect(result.requests[0]?.workflowStatus).toBeUndefined();
	});
});
