import { beforeEach, describe, expect, it, vi } from "vitest";
import { listDemoUsersAction } from "@/app/admin/actions/introductions/list-demo-users";
import { asUserId } from "@/modules/kernel/domain";

const mockGetDemoUsers = vi.fn();
const mockWithAdminAction = vi.fn();

vi.mock("@/app/composition/demo-introductions", () => ({
	getDemoUsers: () => mockGetDemoUsers(),
}));

vi.mock("@/app/admin/actions/auth-utils", () => ({
	withAdminAction: (
		options: { permissionKey: string; fallbackError: string },
		action: () => Promise<unknown>,
	) => mockWithAdminAction(options, action),
}));

describe("listDemoUsersAction", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockWithAdminAction.mockImplementation(async (_options, action) => {
			const result = await action();
			return { success: true, ...result };
		});
	});

	it("uses INTRODUCTIONS_WRITE permission and maps demo users", async () => {
		mockGetDemoUsers.mockResolvedValueOnce([
			{
				id: asUserId("demo_1"),
				name: "Demo User",
				email: "demo@example.com",
			},
		]);

		const result = await listDemoUsersAction();

		expect(mockWithAdminAction).toHaveBeenCalledWith(
			expect.objectContaining({
				permissionKey: "admin:introductions:write",
			}),
			expect.any(Function),
		);
		expect(result).toEqual({
			success: true,
			users: [{ id: "demo_1", name: "Demo User", email: "demo@example.com" }],
		});
	});
});
