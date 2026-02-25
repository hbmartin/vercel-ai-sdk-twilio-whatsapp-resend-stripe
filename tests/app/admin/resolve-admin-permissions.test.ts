import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AvailableSectionKeys } from "@/components/admin/types";
import type { AdminPermission, PermissionKey } from "@/modules/admin";
import { PERMISSION_KEYS } from "@/modules/admin";
import { asUserId } from "@/modules/kernel/domain";

vi.mock("react", async (importOriginal) => {
	const actual = await importOriginal<typeof import("react")>();
	return { ...actual, cache: <T>(fn: T) => fn };
});

const mockAuth = vi.fn();
vi.mock("@/app/(auth)/auth", () => ({ auth: () => mockAuth() }));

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

const GLOBAL_SCOPE = { scopeType: "global" as const };

function globalPermission(key: PermissionKey): AdminPermission {
	return { permissionKey: key, scope: GLOBAL_SCOPE };
}

const ALL_SECTION_KEYS: AvailableSectionKeys[] = [
	"managers",
	"access",
	"audit",
	"introductions",
	"invites",
	"subscriptions",
	"messages",
	"events",
	"templates",
	"email-status",
	"twilio-alerts",
];

async function callResolve() {
	const { resolveAdminPermissions } = await import(
		"@/app/(admin)/resolve-admin-permissions"
	);
	return resolveAdminPermissions();
}

function authenticatedSession(
	id = "user-1",
	email: string | null = "user@test.com",
) {
	return { user: { id, email } };
}

describe("resolveAdminPermissions", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockGetActorPermissions.mockResolvedValue([]);
	});

	describe("unauthenticated flow", () => {
		it("returns unauthenticated when session is null", async () => {
			mockAuth.mockResolvedValue(null);

			const result = await callResolve();

			expect(result).toEqual({ status: "unauthenticated" });
			expect(mockGetActorPermissions).not.toHaveBeenCalled();
		});

		it("returns unauthenticated when session has no user", async () => {
			mockAuth.mockResolvedValue({ user: null });

			const result = await callResolve();

			expect(result).toEqual({ status: "unauthenticated" });
		});

		it("returns unauthenticated when user has no id", async () => {
			mockAuth.mockResolvedValue({ user: { email: "a@b.com" } });

			const result = await callResolve();

			expect(result).toEqual({ status: "unauthenticated" });
		});
	});

	describe("unauthorized flow", () => {
		it("returns authenticated with hasAnyPermission false when no global permissions", async () => {
			mockAuth.mockResolvedValue(authenticatedSession());
			mockGetActorPermissions.mockResolvedValue([]);

			const result = await callResolve();

			expect(result.status).toBe("authenticated");
			if (result.status !== "authenticated") {
				return;
			}
			expect(result.hasAnyPermission).toBe(false);
		});

		it("calls getActorPermissions with the correct userId", async () => {
			mockAuth.mockResolvedValue(authenticatedSession("admin-42"));

			await callResolve();

			expect(mockGetActorPermissions).toHaveBeenCalledWith({
				userId: asUserId("admin-42"),
			});
		});

		it("sets all write flags to false when no permissions", async () => {
			mockAuth.mockResolvedValue(authenticatedSession());

			const result = await callResolve();

			expect(result.status).toBe("authenticated");
			if (result.status !== "authenticated") {
				return;
			}
			expect(result.permissions.canEditUsers).toBe(false);
			expect(result.permissions.canManageAccess).toBe(false);
			expect(result.permissions.canWriteMessages).toBe(false);
			expect(result.permissions.canWriteEvents).toBe(false);
			expect(result.permissions.canWriteTemplates).toBe(false);
			expect(result.permissions.canWriteInvites).toBe(false);
		});

		it("sets all sections to false when no permissions", async () => {
			mockAuth.mockResolvedValue(authenticatedSession());

			const result = await callResolve();

			expect(result.status).toBe("authenticated");
			if (result.status !== "authenticated") {
				return;
			}
			for (const key of ALL_SECTION_KEYS) {
				expect(result.permissions.availableSections?.[key]).toBe(false);
			}
		});

		it("preserves userEmail from session", async () => {
			mockAuth.mockResolvedValue(
				authenticatedSession("user-1", "me@example.com"),
			);

			const result = await callResolve();

			expect(result.status).toBe("authenticated");
			if (result.status !== "authenticated") {
				return;
			}
			expect(result.permissions.userEmail).toBe("me@example.com");
		});

		it("sets userEmail to undefined when session email is null", async () => {
			mockAuth.mockResolvedValue(authenticatedSession("user-1", null));

			const result = await callResolve();

			expect(result.status).toBe("authenticated");
			if (result.status !== "authenticated") {
				return;
			}
			expect(result.permissions.userEmail).toBeUndefined();
		});
	});

	describe("authorized flow", () => {
		it("returns hasAnyPermission true with a single global permission", async () => {
			mockAuth.mockResolvedValue(authenticatedSession("admin-1"));
			mockGetActorPermissions.mockResolvedValue([
				globalPermission(PERMISSION_KEYS.USERS_READ),
			]);

			const result = await callResolve();

			expect(result.status).toBe("authenticated");
			if (result.status !== "authenticated") {
				return;
			}
			expect(result.hasAnyPermission).toBe(true);
		});

		it("returns hasAnyPermission true with all permissions", async () => {
			mockAuth.mockResolvedValue(authenticatedSession("admin-1"));
			mockGetActorPermissions.mockResolvedValue(
				Object.values(PERMISSION_KEYS).map(globalPermission),
			);

			const result = await callResolve();

			expect(result.status).toBe("authenticated");
			if (result.status !== "authenticated") {
				return;
			}
			expect(result.hasAnyPermission).toBe(true);
		});
	});

	describe("computeAvailableSections via resolveAdminPermissions", () => {
		const SECTION_PERMISSION_MAP: [PermissionKey, AvailableSectionKeys[]][] = [
			[PERMISSION_KEYS.USERS_READ, ["managers"]],
			[PERMISSION_KEYS.ACCESS_READ, ["access"]],
			[PERMISSION_KEYS.AUDIT_READ, ["audit"]],
			[PERMISSION_KEYS.INTRODUCTIONS_READ, ["introductions", "email-status"]],
			[PERMISSION_KEYS.INVITES_READ, ["invites"]],
			[PERMISSION_KEYS.SUBSCRIPTIONS_READ, ["subscriptions"]],
			[PERMISSION_KEYS.MESSAGES_READ, ["messages", "twilio-alerts"]],
			[PERMISSION_KEYS.EVENTS_READ, ["events"]],
			[PERMISSION_KEYS.TEMPLATES_READ, ["templates"]],
		];

		it.each(
			SECTION_PERMISSION_MAP,
		)("permission %s enables sections %j", async (permissionKey, expectedSections) => {
			mockAuth.mockResolvedValue(authenticatedSession("admin-1"));
			mockGetActorPermissions.mockResolvedValue([
				globalPermission(permissionKey),
			]);

			const result = await callResolve();
			expect(result.status).toBe("authenticated");
			if (result.status !== "authenticated") {
				return;
			}
			const sections = result.permissions.availableSections;

			for (const section of expectedSections) {
				expect(sections?.[section]).toBe(true);
			}
			const remainingSections = ALL_SECTION_KEYS.filter(
				(s) => !expectedSections.includes(s),
			);
			for (const section of remainingSections) {
				expect(sections?.[section]).toBe(false);
			}
		});

		it("enables all sections when all read permissions are present", async () => {
			mockAuth.mockResolvedValue(authenticatedSession("admin-1"));
			const readPermissions = SECTION_PERMISSION_MAP.map(([key]) =>
				globalPermission(key),
			);
			mockGetActorPermissions.mockResolvedValue(readPermissions);

			const result = await callResolve();
			expect(result.status).toBe("authenticated");
			if (result.status !== "authenticated") {
				return;
			}
			const sections = result.permissions.availableSections;

			for (const key of ALL_SECTION_KEYS) {
				expect(sections?.[key]).toBe(true);
			}
		});
	});

	describe("computeWritePermissions via resolveAdminPermissions", () => {
		const WRITE_PERMISSION_MAP: [PermissionKey, string][] = [
			[PERMISSION_KEYS.USERS_WRITE, "canEditUsers"],
			[PERMISSION_KEYS.ACCESS_WRITE, "canManageAccess"],
			[PERMISSION_KEYS.MESSAGES_WRITE, "canWriteMessages"],
			[PERMISSION_KEYS.EVENTS_WRITE, "canWriteEvents"],
			[PERMISSION_KEYS.TEMPLATES_WRITE, "canWriteTemplates"],
			[PERMISSION_KEYS.INVITES_WRITE, "canWriteInvites"],
		];

		it.each(
			WRITE_PERMISSION_MAP,
		)("permission %s sets %s to true", async (permissionKey, flag) => {
			mockAuth.mockResolvedValue(authenticatedSession("admin-1"));
			mockGetActorPermissions.mockResolvedValue([
				globalPermission(permissionKey),
			]);

			const result = await callResolve();
			expect(result.status).toBe("authenticated");
			if (result.status !== "authenticated") {
				return;
			}
			const perms = result.permissions as unknown as Record<string, boolean>;

			expect(perms[flag]).toBe(true);
			const otherFlags = WRITE_PERMISSION_MAP.filter(([, f]) => f !== flag).map(
				([, f]) => f,
			);
			for (const otherFlag of otherFlags) {
				expect(perms[otherFlag]).toBe(false);
			}
		});

		it("sets all write flags to true when all write permissions are present", async () => {
			mockAuth.mockResolvedValue(authenticatedSession("admin-1"));
			mockGetActorPermissions.mockResolvedValue(
				WRITE_PERMISSION_MAP.map(([key]) => globalPermission(key)),
			);

			const result = await callResolve();
			expect(result.status).toBe("authenticated");
			if (result.status !== "authenticated") {
				return;
			}
			expect(result.permissions.canEditUsers).toBe(true);
			expect(result.permissions.canManageAccess).toBe(true);
			expect(result.permissions.canWriteMessages).toBe(true);
			expect(result.permissions.canWriteEvents).toBe(true);
			expect(result.permissions.canWriteTemplates).toBe(true);
			expect(result.permissions.canWriteInvites).toBe(true);
		});
	});
});
