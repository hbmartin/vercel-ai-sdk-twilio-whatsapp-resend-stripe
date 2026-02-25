import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAppErrorFromCode } from "@/modules/kernel/domain";

const mocks = vi.hoisted(() => ({
	assertPermission: vi.fn(),
}));

vi.mock("@/app/composition/admin", () => ({
	getAdminUseCases: () => ({
		assertPermission: mocks.assertPermission,
	}),
}));

function buildSession(id: string) {
	return {
		expires: "2099-01-01T00:00:00.000Z",
		user: {
			id,
		},
	};
}

describe("verifyAdminAuth", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.assertPermission.mockResolvedValue(undefined);
	});

	it("returns unauthorized response when session is missing", async () => {
		const { isAdminAuthSuccess, verifyAdminAuth } = await import(
			"@/modules/admin/transport/verify-admin-auth"
		);

		const result = await verifyAdminAuth({ session: null });

		expect(isAdminAuthSuccess(result)).toBe(false);
		if (!isAdminAuthSuccess(result)) {
			expect(result.status).toBe(401);
		}
	});

	it("returns actor and use cases when authentication succeeds", async () => {
		const { isAdminAuthSuccess, verifyAdminAuth } = await import(
			"@/modules/admin/transport/verify-admin-auth"
		);

		const result = await verifyAdminAuth({
			session: buildSession("user-1"),
		});

		expect(isAdminAuthSuccess(result)).toBe(true);
		if (isAdminAuthSuccess(result)) {
			expect(result.actorUserId).toBe("user-1");
		}
		expect(mocks.assertPermission).not.toHaveBeenCalled();
	});

	it("enforces required permissions when provided", async () => {
		const { isAdminAuthSuccess, verifyAdminAuth } = await import(
			"@/modules/admin/transport/verify-admin-auth"
		);

		const result = await verifyAdminAuth({
			session: buildSession("user-1"),
			requiredPermission: "admin:audit:read",
		});

		expect(isAdminAuthSuccess(result)).toBe(true);
		expect(mocks.assertPermission).toHaveBeenCalledWith({
			actorUserId: "user-1",
			permissionKey: "admin:audit:read",
			scope: { scopeType: "global" },
		});
	});

	it("returns mapped error response when permission assertion fails", async () => {
		mocks.assertPermission.mockRejectedValueOnce(
			createAppErrorFromCode("forbidden:api"),
		);
		const { isAdminAuthSuccess, verifyAdminAuth } = await import(
			"@/modules/admin/transport/verify-admin-auth"
		);

		const result = await verifyAdminAuth({
			session: buildSession("user-1"),
			requiredPermission: "admin:access:read",
		});

		expect(isAdminAuthSuccess(result)).toBe(false);
		if (!isAdminAuthSuccess(result)) {
			expect(result.status).toBe(403);
		}
	});
});
