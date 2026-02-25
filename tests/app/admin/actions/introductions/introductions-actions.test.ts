import { beforeEach, describe, expect, it, vi } from "vitest";

const mockUseCases = vi.hoisted(() => ({
	listIntroductionRequests: vi.fn(),
	getIntroductionRequestDetail: vi.fn(),
	searchInternalCandidatesByName: vi.fn(),
	generateMutualIntroDraft: vi.fn(),
	sendIntroduction: vi.fn(),
}));

const mockWithAdminAction = vi.fn();

vi.mock("@/app/composition/introductions", () => ({
	getIntroductionsUseCases: () => mockUseCases,
}));

vi.mock("@/app/admin/actions/auth-utils", () => ({
	withAdminAction: (
		options: { permissionKey: string; fallbackError: string },
		action: (session: { userId: string }) => Promise<unknown>,
	) => mockWithAdminAction(options, action),
}));

describe("introductions admin actions", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockWithAdminAction.mockImplementation(async (_options, action) => {
			const result = await action({ userId: "admin-1" });
			return { success: true, ...result };
		});
	});

	it("list action uses INTRODUCTIONS_READ permission", async () => {
		mockUseCases.listIntroductionRequests.mockResolvedValue([]);
		const { listIntroductionRequestsAction } = await import(
			"@/app/admin/actions/introductions/list-introduction-requests"
		);

		await listIntroductionRequestsAction({ openOnly: true });

		expect(mockWithAdminAction).toHaveBeenCalledWith(
			expect.objectContaining({
				permissionKey: "admin:introductions:read",
			}),
			expect.any(Function),
		);
	});

	it("search action uses INTRODUCTIONS_WRITE permission", async () => {
		mockUseCases.searchInternalCandidatesByName.mockResolvedValue([]);
		const { searchInternalCandidatesAction } = await import(
			"@/app/admin/actions/introductions/search-internal-candidates"
		);

		await searchInternalCandidatesAction({
			requesterUserId: "user-1",
			query: "alice",
		});

		expect(mockWithAdminAction).toHaveBeenCalledWith(
			expect.objectContaining({
				permissionKey: "admin:introductions:write",
			}),
			expect.any(Function),
		);
	});

	it("send action passes admin session user id and returns use-case outcome", async () => {
		mockUseCases.sendIntroduction.mockResolvedValue({
			outcome: "email_failed",
			requesterName: "Requester",
			candidateName: "Candidate",
		});
		const { sendIntroductionAction } = await import(
			"@/app/admin/actions/introductions/send-introduction"
		);
		const result = await sendIntroductionAction({
			requestId: "request-1",
			selectedUserId: "candidate-1",
			aiIntro: "AI intro",
			editedIntro:
				"This is a sufficiently long edited intro text for action tests to pass minimum validation constraints from the use case layer.",
		});

		expect(mockUseCases.sendIntroduction).toHaveBeenCalledWith(
			expect.objectContaining({
				createdByAdminId: "admin-1",
			}),
		);
		expect(result).toEqual({
			success: true,
			result: {
				outcome: "email_failed",
				requesterName: "Requester",
				candidateName: "Candidate",
			},
		});
	});
});
