import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSION_KEYS } from "@/modules/admin/domain/permissions";
import { asUserId } from "@/modules/kernel/domain";

const mockAuth = vi.fn();
vi.mock("@/app/(auth)/auth", () => ({
	auth: () => mockAuth(),
}));

const mockAssertPermission = vi.fn();
vi.mock("@/app/composition/admin", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("@/app/composition/admin")>();
	return {
		...actual,
		getAdminUseCases: () => ({
			assertPermission: mockAssertPermission,
		}),
	};
});

const redirect = vi.fn(() => {
	throw new Error("redirect");
});
vi.mock("next/navigation", () => ({
	redirect,
}));

describe("withAdminPermission", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("redirects to login when no session", async () => {
		mockAuth.mockResolvedValue(null);
		const { withAdminPermission } = await import(
			"@/app/(admin)/admin/shared/with-admin-permission"
		);

		const Page = withAdminPermission({
			permissionKey: PERMISSION_KEYS.SUBSCRIPTIONS_READ,
			Component: () => <div />,
		});

		await expect(Page({})).rejects.toThrow("redirect");

		expect(redirect).toHaveBeenCalledWith("/login");
		expect(mockAssertPermission).not.toHaveBeenCalled();
	});

	it("redirects to login when session has no user id", async () => {
		mockAuth.mockResolvedValue({ user: { email: "admin@example.com" } });
		const { withAdminPermission } = await import(
			"@/app/(admin)/admin/shared/with-admin-permission"
		);

		const Page = withAdminPermission({
			permissionKey: PERMISSION_KEYS.INVITES_READ,
			Component: () => <div />,
		});

		await expect(Page({})).rejects.toThrow("redirect");

		expect(redirect).toHaveBeenCalledWith("/login");
		expect(mockAssertPermission).not.toHaveBeenCalled();
	});

	it("asserts permission and returns wrapped component element", async () => {
		mockAuth.mockResolvedValue({ user: { id: "user-123" } });
		mockAssertPermission.mockResolvedValue(undefined);
		const { withAdminPermission } = await import(
			"@/app/(admin)/admin/shared/with-admin-permission"
		);

		interface TestProps {
			label: string;
		}

		const Component = ({ label }: TestProps) => <div>{label}</div>;

		const Page = withAdminPermission<TestProps>({
			permissionKey: PERMISSION_KEYS.SUBSCRIPTIONS_READ,
			Component,
		});

		const result: ReactElement = await Page({ label: "ok" });

		expect(mockAssertPermission).toHaveBeenCalledWith({
			actorUserId: asUserId("user-123"),
			permissionKey: PERMISSION_KEYS.SUBSCRIPTIONS_READ,
			scope: { scopeType: "global" },
		});
		expect(result.type).toBe(Component);
		expect(result.props).toMatchObject({ label: "ok" });
	});

	it("propagates permission errors", async () => {
		mockAuth.mockResolvedValue({ user: { id: "user-123" } });
		mockAssertPermission.mockRejectedValue(new Error("Permission denied"));
		const { withAdminPermission } = await import(
			"@/app/(admin)/admin/shared/with-admin-permission"
		);

		const Page = withAdminPermission({
			permissionKey: PERMISSION_KEYS.INVITES_READ,
			Component: () => <div />,
		});

		await expect(Page({})).rejects.toThrow("Permission denied");
	});
});
