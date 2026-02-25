import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGetEmailStatusSummaryUseCase = vi.fn();
const mockWithAdminAction = vi.fn();

vi.mock("@/app/composition/email", () => ({
	getEmailStatusUseCases: () => ({
		listRecentEmailStatuses: vi.fn(),
		getEmailStatusSummary: mockGetEmailStatusSummaryUseCase,
	}),
}));

vi.mock("@/app/admin/actions/auth-utils", () => ({
	withAdminAction: (
		options: { permissionKey: string; fallbackError: string },
		action: () => Promise<unknown>,
	) => mockWithAdminAction(options, action),
}));

describe("getEmailStatusSummary action", () => {
	vi.setConfig({ testTimeout: 20_000 });
	beforeEach(() => {
		vi.clearAllMocks();
		mockWithAdminAction.mockImplementation(async (_options, action) => {
			const result = await action();
			return { success: true, ...result };
		});
	});

	it("returns summary from use case", async () => {
		mockGetEmailStatusSummaryUseCase.mockResolvedValueOnce({
			bounced: 1,
			clicked: 3,
			complained: 0,
			delivered: 8,
			delivery_delayed: 2,
			failed: 2,
			opened: 4,
			received: 1,
			scheduled: 6,
			sent: 10,
			suppressed: 0,
		});

		const { getEmailStatusSummary } = await import(
			"@/app/admin/actions/email-status/get-email-status-summary"
		);
		const result = await getEmailStatusSummary();

		expect(result).toEqual({
			success: true,
			summary: {
				bounced: 1,
				clicked: 3,
				complained: 0,
				delivered: 8,
				delivery_delayed: 2,
				failed: 2,
				opened: 4,
				received: 1,
				scheduled: 6,
				sent: 10,
				suppressed: 0,
			},
		});
	});

	it("uses INTRODUCTIONS_READ permission", async () => {
		mockGetEmailStatusSummaryUseCase.mockResolvedValueOnce({
			bounced: 0,
			clicked: 0,
			complained: 0,
			delivered: 0,
			delivery_delayed: 0,
			failed: 0,
			opened: 0,
			received: 0,
			scheduled: 0,
			sent: 0,
			suppressed: 0,
		});
		const { getEmailStatusSummary } = await import(
			"@/app/admin/actions/email-status/get-email-status-summary"
		);

		await getEmailStatusSummary();

		expect(mockWithAdminAction).toHaveBeenCalledWith(
			expect.objectContaining({
				permissionKey: "admin:introductions:read",
				fallbackError: "Failed to load email status summary",
			}),
			expect.any(Function),
		);
	});
});
