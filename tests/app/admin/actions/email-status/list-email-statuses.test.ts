import { beforeEach, describe, expect, it, vi } from "vitest";

const mockListRecentEmailStatuses = vi.fn();
const mockWithAdminAction = vi.fn();

vi.mock("@/app/composition/email", () => ({
	getEmailStatusUseCases: () => ({
		listRecentEmailStatuses: mockListRecentEmailStatuses,
		getEmailStatusSummary: vi.fn(),
	}),
}));

vi.mock("@/app/admin/actions/auth-utils", () => ({
	withAdminAction: (
		options: { permissionKey: string; fallbackError: string },
		action: () => Promise<unknown>,
	) => mockWithAdminAction(options, action),
}));

describe("listEmailStatuses action", () => {
	vi.setConfig({ testTimeout: 20_000 });
	beforeEach(() => {
		vi.clearAllMocks();
		mockWithAdminAction.mockImplementation(async (_options, action) => {
			const result = await action();
			return { success: true, ...result };
		});
	});

	it("returns records from use case", async () => {
		mockListRecentEmailStatuses.mockResolvedValueOnce([
			{
				id: "row-1",
				status: "sent",
				createdAt: new Date(),
				lastUpdatedAt: new Date(),
			},
		]);

		const { listEmailStatuses } = await import(
			"@/app/admin/actions/email-status/list-email-statuses"
		);
		const result = await listEmailStatuses({ limit: 20, status: "sent" });

		expect(result).toMatchObject({ success: true });
		expect(mockListRecentEmailStatuses).toHaveBeenCalledWith({
			limit: 20,
			status: "sent",
		});
	});

	it("uses INTRODUCTIONS_READ permission", async () => {
		mockListRecentEmailStatuses.mockResolvedValueOnce([]);
		const { listEmailStatuses } = await import(
			"@/app/admin/actions/email-status/list-email-statuses"
		);

		await listEmailStatuses();

		expect(mockWithAdminAction).toHaveBeenCalledWith(
			expect.objectContaining({
				permissionKey: "admin:introductions:read",
				fallbackError: "Failed to load email statuses",
			}),
			expect.any(Function),
		);
	});

	it("returns auth/permission errors unchanged", async () => {
		mockWithAdminAction.mockResolvedValueOnce({
			success: false,
			error: "Unauthorized",
			code: "unauthorized",
		});
		const { listEmailStatuses } = await import(
			"@/app/admin/actions/email-status/list-email-statuses"
		);

		const result = await listEmailStatuses();
		expect(result).toEqual({
			success: false,
			error: "Unauthorized",
			code: "unauthorized",
		});
	});
});
