import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { asUserId } from "@/modules/kernel/domain";

const mockNotFound = vi.fn(() => {
	throw new Error("notFound");
});
vi.mock("next/navigation", () => ({
	notFound: mockNotFound,
}));

const mockAuth = vi.fn();
vi.mock("@/app/(auth)/auth", () => ({
	auth: () => mockAuth(),
}));

const mockGetActorPermissions = vi.fn();
vi.mock("@/app/composition/admin", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("@/app/composition/admin")>();
	return {
		...actual,
		getAdminUseCases: () => ({
			getActorPermissions: mockGetActorPermissions,
		}),
	};
});

const mockHasPermission = vi.fn();
vi.mock("@/modules/admin", () => ({
	hasPermission: (...params: unknown[]) => mockHasPermission(...params),
	PERMISSION_KEYS: {
		USERS_READ: "admin:users:read",
		USERS_WRITE: "admin:users:write",
		ACCESS_READ: "admin:access:read",
		ACCESS_WRITE: "admin:access:write",
		AUDIT_READ: "admin:audit:read",
		INTRODUCTIONS_READ: "admin:introductions:read",
		INVITES_READ: "admin:invites:read",
		INVITES_WRITE: "admin:invites:write",
		SUBSCRIPTIONS_READ: "admin:subscriptions:read",
		MESSAGES_READ: "admin:messages:read",
		MESSAGES_WRITE: "admin:messages:write",
		EVENTS_READ: "admin:events:read",
		EVENTS_WRITE: "admin:events:write",
		TEMPLATES_READ: "admin:templates:read",
		TEMPLATES_WRITE: "admin:templates:write",
	},
}));

vi.mock("@/modules/branding/config/shared", () => ({
	brandName: "Test Brand",
}));

const mockAdminProvider = vi.fn(
	({ children }: { children: ReactNode; initialPermissions?: unknown }) => (
		<>{children}</>
	),
);
vi.mock("@/components/admin/admin-context", () => ({
	AdminProvider: ({
		children,
		initialPermissions,
	}: {
		children: ReactNode;
		initialPermissions?: unknown;
	}) => mockAdminProvider({ children, initialPermissions }),
}));

vi.mock("@/components/admin/admin-header", () => ({
	AdminHeader: () => <div>header</div>,
}));

vi.mock("@/components/admin/admin-shell", () => ({
	AdminLastPageTracker: () => null,
}));

vi.mock("@/components/admin/admin-nav-links", () => ({
	AdminNavLinks: ({ visibleKeys }: { visibleKeys: string[] }) => (
		<div>nav-links-{visibleKeys.length}</div>
	),
}));

vi.mock("@/components/admin/nav-items-skeleton", () => ({
	NavItemsSkeleton: () => <div>nav-skeleton</div>,
}));

describe("AdminLayout", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockGetActorPermissions.mockResolvedValue([]);
	});

	it("renders synchronously without an outer Suspense wrapper", async () => {
		const { default: AdminLayout } = await import("@/app/(admin)/layout");

		const result = AdminLayout({ children: <div>child</div> });

		expect(result.type).toBe("div");
		expect(mockAuth).not.toHaveBeenCalled();
	});

	describe("AdminPermissionsGate", () => {
		async function renderGate() {
			const mod = await import("@/app/(admin)/layout");
			const layout = mod.default({ children: <div>child</div> });
			// children: [AdminHeader, Suspense(AdminLastPageTracker), div.flex]
			const flexRow = layout.props.children[2];
			// flexRow children: [SidebarShell, main]
			const main = flexRow.props.children[1];
			const suspense = main.props.children;
			const gate = suspense.props.children;
			return gate.type({ children: <div>child</div> });
		}

		it("calls notFound when no authenticated user exists", async () => {
			mockAuth.mockResolvedValue(null);

			await expect(renderGate()).rejects.toThrow("notFound");
			expect(mockGetActorPermissions).not.toHaveBeenCalled();
		});

		it("calls notFound when admin has no permissions", async () => {
			mockAuth.mockResolvedValue({
				user: { id: "admin-1", email: "admin@example.com" },
			});
			mockHasPermission.mockReturnValue(false);

			await expect(renderGate()).rejects.toThrow("notFound");
			expect(mockGetActorPermissions).toHaveBeenCalledWith({
				userId: asUserId("admin-1"),
			});
		});

		it("provides permissions to AdminProvider when authorized", async () => {
			mockAuth.mockResolvedValue({
				user: { id: "admin-1", email: "admin@example.com" },
			});
			mockHasPermission.mockReturnValue(true);

			const resolved = await renderGate();

			expect(resolved.props.initialPermissions).toMatchObject({
				userEmail: "admin@example.com",
			});
		});
	});
});
