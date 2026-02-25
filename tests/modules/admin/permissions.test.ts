import { describe, expect, it } from "vitest";
import {
	doesScopeCover,
	expandPermissions,
	getImplyingPermission,
	getPermissionResource,
	hasPermission,
	isAdminPermission,
	isPermissionScope,
	isSameScope,
	isScopeType,
	isValidPermissionKey,
	normalizeScope,
	PERMISSION_IMPLIED_BY,
	PERMISSION_IMPLIES,
	PERMISSION_KEYS,
	PERMISSION_RESOURCES,
	type PermissionKey,
	type PermissionScope,
	parsePermissionKey,
} from "@/modules/admin/domain";
import { InvalidPermissionKeyError } from "@/modules/admin/domain/errors";

describe("admin permission domain", () => {
	it("defaults to global scope when none provided", () => {
		expect(normalizeScope()).toEqual({ scopeType: "global" });
	});

	it("rejects global scope with scopeId", () => {
		expect(() =>
			normalizeScope({ scopeType: "global", scopeId: "tenant-1" }),
		).toThrow("Invalid permission scope.");
	});

	it("accepts scoped permissions with scopeId", () => {
		expect(normalizeScope({ scopeType: "org", scopeId: "org-1" })).toEqual({
			scopeType: "org",
			scopeId: "org-1",
		});
	});

	it("expands implied permissions", () => {
		const expanded = expandPermissions([
			{
				permissionKey: PERMISSION_KEYS.USERS_WRITE,
				scope: { scopeType: "global" },
			},
		]);

		expect(expanded).toEqual(
			expect.arrayContaining([
				{
					permissionKey: PERMISSION_KEYS.USERS_WRITE,
					scope: { scopeType: "global" },
				},
				{
					permissionKey: PERMISSION_KEYS.USERS_READ,
					scope: { scopeType: "global" },
				},
			]),
		);
	});

	it("treats global permissions as covering scoped checks", () => {
		const permissions = [
			{
				permissionKey: PERMISSION_KEYS.ACCESS_READ,
				scope: { scopeType: "global" },
			},
		];

		expect(
			hasPermission(permissions, PERMISSION_KEYS.ACCESS_READ, {
				scopeType: "org",
				scopeId: "org-42",
			}),
		).toBe(true);
	});

	it("returns false when org-scoped permission does not match different scopeId", () => {
		const permissions = [
			{
				permissionKey: PERMISSION_KEYS.ACCESS_READ,
				scope: { scopeType: "org" as const, scopeId: "org-1" },
			},
		];

		expect(
			hasPermission(permissions, PERMISSION_KEYS.ACCESS_READ, {
				scopeType: "org",
				scopeId: "org-2",
			}),
		).toBe(false);
	});

	it("returns false when permission key is not present", () => {
		const permissions = [
			{
				permissionKey: PERMISSION_KEYS.USERS_READ,
				scope: { scopeType: "global" as const },
			},
		];

		expect(
			hasPermission(permissions, PERMISSION_KEYS.ACCESS_READ, {
				scopeType: "global",
			}),
		).toBe(false);
	});

	it("returns false for tenant-scoped permission with different tenant id", () => {
		const permissions = [
			{
				permissionKey: PERMISSION_KEYS.ACCESS_READ,
				scope: { scopeType: "tenant" as const, scopeId: "tenant-1" },
			},
		];

		expect(
			hasPermission(permissions, PERMISSION_KEYS.ACCESS_READ, {
				scopeType: "tenant",
				scopeId: "tenant-2",
			}),
		).toBe(false);
	});

	it("returns false for tenant-scoped permission when checking org scope", () => {
		const permissions = [
			{
				permissionKey: PERMISSION_KEYS.ACCESS_READ,
				scope: { scopeType: "tenant" as const, scopeId: "tenant-1" },
			},
		];

		expect(
			hasPermission(permissions, PERMISSION_KEYS.ACCESS_READ, {
				scopeType: "org",
				scopeId: "org-1",
			}),
		).toBe(false);
	});
});

describe("getImplyingPermission", () => {
	it("returns the implying permission for implied permissions", () => {
		expect(getImplyingPermission(PERMISSION_KEYS.USERS_READ)).toBe(
			PERMISSION_KEYS.USERS_WRITE,
		);
		expect(getImplyingPermission(PERMISSION_KEYS.ACCESS_READ)).toBe(
			PERMISSION_KEYS.ACCESS_WRITE,
		);
		expect(getImplyingPermission(PERMISSION_KEYS.MESSAGES_READ)).toBe(
			PERMISSION_KEYS.MESSAGES_WRITE,
		);
		expect(getImplyingPermission(PERMISSION_KEYS.EVENTS_READ)).toBe(
			PERMISSION_KEYS.EVENTS_WRITE,
		);
	});

	it("returns undefined for permissions without an implier", () => {
		expect(getImplyingPermission(PERMISSION_KEYS.USERS_WRITE)).toBeUndefined();
		expect(getImplyingPermission(PERMISSION_KEYS.ACCESS_WRITE)).toBeUndefined();
		expect(getImplyingPermission(PERMISSION_KEYS.AUDIT_READ)).toBeUndefined();
		expect(
			getImplyingPermission(PERMISSION_KEYS.MESSAGES_WRITE),
		).toBeUndefined();
	});
});

describe("PERMISSION_IMPLIED_BY uniqueness invariant", () => {
	it("ensures no permission is implied by multiple permissions", () => {
		const impliedByCount = new Map<PermissionKey, PermissionKey[]>();

		for (const [implier, impliedList] of Object.entries(PERMISSION_IMPLIES)) {
			for (const implied of impliedList) {
				const existing = impliedByCount.get(implied) ?? [];
				existing.push(implier as PermissionKey);
				impliedByCount.set(implied, existing);
			}
		}

		for (const [implied, impliers] of impliedByCount) {
			expect(
				impliers.length,
				`Permission ${implied} is implied by multiple permissions: ${impliers.join(", ")}`,
			).toBe(1);
		}
	});

	it("contains expected mappings in PERMISSION_IMPLIED_BY", () => {
		expect(PERMISSION_IMPLIED_BY[PERMISSION_KEYS.USERS_READ]).toBe(
			PERMISSION_KEYS.USERS_WRITE,
		);
		expect(PERMISSION_IMPLIED_BY[PERMISSION_KEYS.ACCESS_READ]).toBe(
			PERMISSION_KEYS.ACCESS_WRITE,
		);
		expect(PERMISSION_IMPLIED_BY[PERMISSION_KEYS.MESSAGES_READ]).toBe(
			PERMISSION_KEYS.MESSAGES_WRITE,
		);
		expect(PERMISSION_IMPLIED_BY[PERMISSION_KEYS.EVENTS_READ]).toBe(
			PERMISSION_KEYS.EVENTS_WRITE,
		);
	});

	it("has undefined for permissions not implied by any other", () => {
		expect(PERMISSION_IMPLIED_BY[PERMISSION_KEYS.USERS_WRITE]).toBeUndefined();
		expect(PERMISSION_IMPLIED_BY[PERMISSION_KEYS.ACCESS_WRITE]).toBeUndefined();
		expect(PERMISSION_IMPLIED_BY[PERMISSION_KEYS.AUDIT_READ]).toBeUndefined();
		expect(
			PERMISSION_IMPLIED_BY[PERMISSION_KEYS.MESSAGES_WRITE],
		).toBeUndefined();
	});
});

describe("isValidPermissionKey", () => {
	it("returns true for valid permission keys", () => {
		expect(isValidPermissionKey("admin:access:read")).toBe(true);
		expect(isValidPermissionKey("admin:access:write")).toBe(true);
		expect(isValidPermissionKey("admin:users:read")).toBe(true);
		expect(isValidPermissionKey("admin:users:write")).toBe(true);
		expect(isValidPermissionKey("admin:audit:read")).toBe(true);
		expect(isValidPermissionKey("admin:messages:read")).toBe(true);
		expect(isValidPermissionKey("admin:messages:write")).toBe(true);
		expect(isValidPermissionKey("admin:events:read")).toBe(true);
		expect(isValidPermissionKey("admin:events:write")).toBe(true);
		expect(isValidPermissionKey("admin:templates:read")).toBe(true);
		expect(isValidPermissionKey("admin:templates:write")).toBe(true);
	});

	it("returns false for invalid permission keys", () => {
		expect(isValidPermissionKey("")).toBe(false);
		expect(isValidPermissionKey("admin")).toBe(false);
		expect(isValidPermissionKey("admin:access")).toBe(false);
		expect(isValidPermissionKey("admin:invalid:read")).toBe(false);
		expect(isValidPermissionKey("other:access:read")).toBe(false);
		expect(isValidPermissionKey("ADMIN:ACCESS:READ")).toBe(false);
	});
});

describe("parsePermissionKey", () => {
	it("returns the key for valid permission keys", () => {
		expect(parsePermissionKey("admin:access:read")).toBe("admin:access:read");
		expect(parsePermissionKey("admin:users:write")).toBe("admin:users:write");
	});

	it("throws InvalidPermissionKeyError for invalid keys", () => {
		expect(() => parsePermissionKey("invalid")).toThrow(
			InvalidPermissionKeyError,
		);
		expect(() => parsePermissionKey("admin:fake:read")).toThrow(
			InvalidPermissionKeyError,
		);
	});
});

describe("getPermissionResource", () => {
	it("extracts resource from permission key", () => {
		expect(getPermissionResource(PERMISSION_KEYS.ACCESS_READ)).toBe("access");
		expect(getPermissionResource(PERMISSION_KEYS.ACCESS_WRITE)).toBe("access");
		expect(getPermissionResource(PERMISSION_KEYS.USERS_READ)).toBe("users");
		expect(getPermissionResource(PERMISSION_KEYS.USERS_WRITE)).toBe("users");
		expect(getPermissionResource(PERMISSION_KEYS.AUDIT_READ)).toBe("audit");
		expect(getPermissionResource(PERMISSION_KEYS.MESSAGES_READ)).toBe(
			"messages",
		);
		expect(getPermissionResource(PERMISSION_KEYS.MESSAGES_WRITE)).toBe(
			"messages",
		);
		expect(getPermissionResource(PERMISSION_KEYS.EVENTS_READ)).toBe("events");
		expect(getPermissionResource(PERMISSION_KEYS.EVENTS_WRITE)).toBe("events");
		expect(getPermissionResource(PERMISSION_KEYS.TEMPLATES_READ)).toBe(
			"templates",
		);
		expect(getPermissionResource(PERMISSION_KEYS.TEMPLATES_WRITE)).toBe(
			"templates",
		);
	});

	it("covers all permission resources", () => {
		for (const resource of PERMISSION_RESOURCES) {
			const readKey = `admin:${resource}:read`;
			if (isValidPermissionKey(readKey)) {
				expect(getPermissionResource(readKey as PermissionKey)).toBe(resource);
			}
		}
	});
});

describe("isScopeType", () => {
	it("returns true for valid scope types", () => {
		expect(isScopeType("global")).toBe(true);
		expect(isScopeType("tenant")).toBe(true);
		expect(isScopeType("org")).toBe(true);
	});

	it("returns false for invalid scope types", () => {
		expect(isScopeType("")).toBe(false);
		expect(isScopeType("invalid")).toBe(false);
		expect(isScopeType("GLOBAL")).toBe(false);
		expect(isScopeType("user")).toBe(false);
	});
});

describe("isPermissionScope", () => {
	it("returns true for valid global scope", () => {
		expect(isPermissionScope({ scopeType: "global" })).toBe(true);
	});

	it("returns true for valid tenant scope with scopeId", () => {
		expect(
			isPermissionScope({ scopeType: "tenant", scopeId: "tenant-1" }),
		).toBe(true);
	});

	it("returns true for valid org scope with scopeId", () => {
		expect(isPermissionScope({ scopeType: "org", scopeId: "org-123" })).toBe(
			true,
		);
	});

	it("returns false for global scope with scopeId", () => {
		expect(isPermissionScope({ scopeType: "global", scopeId: "some-id" })).toBe(
			false,
		);
	});

	it("returns false for tenant scope without scopeId", () => {
		expect(isPermissionScope({ scopeType: "tenant" })).toBe(false);
	});

	it("returns false for org scope without scopeId", () => {
		expect(isPermissionScope({ scopeType: "org" })).toBe(false);
	});

	it("returns false for tenant scope with empty scopeId", () => {
		expect(isPermissionScope({ scopeType: "tenant", scopeId: "" })).toBe(false);
		expect(isPermissionScope({ scopeType: "tenant", scopeId: "   " })).toBe(
			false,
		);
	});

	it("returns false for invalid scope types", () => {
		expect(isPermissionScope({ scopeType: "invalid" })).toBe(false);
	});

	it("returns false for non-object values", () => {
		expect(isPermissionScope(null)).toBe(false);
		expect(isPermissionScope(undefined)).toBe(false);
		expect(isPermissionScope("global")).toBe(false);
		expect(isPermissionScope(123)).toBe(false);
		expect(isPermissionScope([])).toBe(false);
	});
});

describe("isAdminPermission", () => {
	it("returns true for valid admin permission", () => {
		expect(
			isAdminPermission({
				permissionKey: "admin:access:read",
				scope: { scopeType: "global" },
			}),
		).toBe(true);
	});

	it("returns true for scoped admin permission", () => {
		expect(
			isAdminPermission({
				permissionKey: "admin:users:write",
				scope: { scopeType: "org", scopeId: "org-1" },
			}),
		).toBe(true);
	});

	it("returns false for invalid permission key", () => {
		expect(
			isAdminPermission({
				permissionKey: "invalid:key",
				scope: { scopeType: "global" },
			}),
		).toBe(false);
	});

	it("returns false for invalid scope", () => {
		expect(
			isAdminPermission({
				permissionKey: "admin:access:read",
				scope: { scopeType: "invalid" },
			}),
		).toBe(false);
	});

	it("returns false for missing permissionKey", () => {
		expect(
			isAdminPermission({
				scope: { scopeType: "global" },
			}),
		).toBe(false);
	});

	it("returns false for missing scope", () => {
		expect(
			isAdminPermission({
				permissionKey: "admin:access:read",
			}),
		).toBe(false);
	});

	it("returns false for non-object values", () => {
		expect(isAdminPermission(null)).toBe(false);
		expect(isAdminPermission(undefined)).toBe(false);
		expect(isAdminPermission("admin:access:read")).toBe(false);
		expect(isAdminPermission([])).toBe(false);
	});
});

describe("isSameScope", () => {
	it("returns true for identical global scopes", () => {
		const left: PermissionScope = { scopeType: "global" };
		const right: PermissionScope = { scopeType: "global" };
		expect(isSameScope(left, right)).toBe(true);
	});

	it("returns true for identical tenant scopes", () => {
		const left: PermissionScope = { scopeType: "tenant", scopeId: "t-1" };
		const right: PermissionScope = { scopeType: "tenant", scopeId: "t-1" };
		expect(isSameScope(left, right)).toBe(true);
	});

	it("returns true for identical org scopes", () => {
		const left: PermissionScope = { scopeType: "org", scopeId: "o-1" };
		const right: PermissionScope = { scopeType: "org", scopeId: "o-1" };
		expect(isSameScope(left, right)).toBe(true);
	});

	it("returns false for different scope types", () => {
		const global: PermissionScope = { scopeType: "global" };
		const tenant: PermissionScope = { scopeType: "tenant", scopeId: "t-1" };
		expect(isSameScope(global, tenant)).toBe(false);
	});

	it("returns false for different scope ids", () => {
		const left: PermissionScope = { scopeType: "tenant", scopeId: "t-1" };
		const right: PermissionScope = { scopeType: "tenant", scopeId: "t-2" };
		expect(isSameScope(left, right)).toBe(false);
	});

	it("returns false for tenant vs org with same id", () => {
		const tenant: PermissionScope = { scopeType: "tenant", scopeId: "x-1" };
		const org: PermissionScope = { scopeType: "org", scopeId: "x-1" };
		expect(isSameScope(tenant, org)).toBe(false);
	});
});

describe("doesScopeCover", () => {
	it("global covers global", () => {
		const holder: PermissionScope = { scopeType: "global" };
		const required: PermissionScope = { scopeType: "global" };
		expect(doesScopeCover(holder, required)).toBe(true);
	});

	it("global covers tenant scope", () => {
		const holder: PermissionScope = { scopeType: "global" };
		const required: PermissionScope = { scopeType: "tenant", scopeId: "t-1" };
		expect(doesScopeCover(holder, required)).toBe(true);
	});

	it("global covers org scope", () => {
		const holder: PermissionScope = { scopeType: "global" };
		const required: PermissionScope = { scopeType: "org", scopeId: "o-1" };
		expect(doesScopeCover(holder, required)).toBe(true);
	});

	it("tenant does not cover global", () => {
		const holder: PermissionScope = { scopeType: "tenant", scopeId: "t-1" };
		const required: PermissionScope = { scopeType: "global" };
		expect(doesScopeCover(holder, required)).toBe(false);
	});

	it("org does not cover global", () => {
		const holder: PermissionScope = { scopeType: "org", scopeId: "o-1" };
		const required: PermissionScope = { scopeType: "global" };
		expect(doesScopeCover(holder, required)).toBe(false);
	});

	it("tenant covers same tenant", () => {
		const holder: PermissionScope = { scopeType: "tenant", scopeId: "t-1" };
		const required: PermissionScope = { scopeType: "tenant", scopeId: "t-1" };
		expect(doesScopeCover(holder, required)).toBe(true);
	});

	it("tenant does not cover different tenant", () => {
		const holder: PermissionScope = { scopeType: "tenant", scopeId: "t-1" };
		const required: PermissionScope = { scopeType: "tenant", scopeId: "t-2" };
		expect(doesScopeCover(holder, required)).toBe(false);
	});

	it("org covers same org", () => {
		const holder: PermissionScope = { scopeType: "org", scopeId: "o-1" };
		const required: PermissionScope = { scopeType: "org", scopeId: "o-1" };
		expect(doesScopeCover(holder, required)).toBe(true);
	});

	it("org does not cover different org", () => {
		const holder: PermissionScope = { scopeType: "org", scopeId: "o-1" };
		const required: PermissionScope = { scopeType: "org", scopeId: "o-2" };
		expect(doesScopeCover(holder, required)).toBe(false);
	});

	it("tenant does not cover org", () => {
		const holder: PermissionScope = { scopeType: "tenant", scopeId: "x-1" };
		const required: PermissionScope = { scopeType: "org", scopeId: "x-1" };
		expect(doesScopeCover(holder, required)).toBe(false);
	});

	it("org does not cover tenant", () => {
		const holder: PermissionScope = { scopeType: "org", scopeId: "x-1" };
		const required: PermissionScope = { scopeType: "tenant", scopeId: "x-1" };
		expect(doesScopeCover(holder, required)).toBe(false);
	});
});

describe("expandPermissions deduplication", () => {
	it("does not duplicate when same permission added twice", () => {
		const expanded = expandPermissions([
			{
				permissionKey: PERMISSION_KEYS.USERS_READ,
				scope: { scopeType: "global" },
			},
			{
				permissionKey: PERMISSION_KEYS.USERS_READ,
				scope: { scopeType: "global" },
			},
		]);

		const readPermissions = expanded.filter(
			(p) => p.permissionKey === PERMISSION_KEYS.USERS_READ,
		);
		expect(readPermissions).toHaveLength(1);
	});

	it("does not duplicate implied permissions when both explicit and implied exist", () => {
		const expanded = expandPermissions([
			{
				permissionKey: PERMISSION_KEYS.USERS_WRITE,
				scope: { scopeType: "global" },
			},
			{
				permissionKey: PERMISSION_KEYS.USERS_READ,
				scope: { scopeType: "global" },
			},
		]);

		const readPermissions = expanded.filter(
			(p) => p.permissionKey === PERMISSION_KEYS.USERS_READ,
		);
		expect(readPermissions).toHaveLength(1);
	});

	it("keeps permissions separate when scopes differ", () => {
		const expanded = expandPermissions([
			{
				permissionKey: PERMISSION_KEYS.USERS_WRITE,
				scope: { scopeType: "global" },
			},
			{
				permissionKey: PERMISSION_KEYS.USERS_WRITE,
				scope: { scopeType: "org", scopeId: "org-1" },
			},
		]);

		const writePermissions = expanded.filter(
			(p) => p.permissionKey === PERMISSION_KEYS.USERS_WRITE,
		);
		expect(writePermissions).toHaveLength(2);
	});

	it("expands templates permissions correctly", () => {
		const expanded = expandPermissions([
			{
				permissionKey: PERMISSION_KEYS.TEMPLATES_WRITE,
				scope: { scopeType: "global" },
			},
		]);

		expect(expanded).toEqual(
			expect.arrayContaining([
				{
					permissionKey: PERMISSION_KEYS.TEMPLATES_WRITE,
					scope: { scopeType: "global" },
				},
				{
					permissionKey: PERMISSION_KEYS.TEMPLATES_READ,
					scope: { scopeType: "global" },
				},
			]),
		);
	});
});

describe("normalizeScope additional cases", () => {
	it("trims whitespace from scopeId", () => {
		const result = normalizeScope({ scopeType: "tenant", scopeId: "  t-1  " });
		expect(result).toEqual({ scopeType: "tenant", scopeId: "t-1" });
	});

	it("throws for tenant scope with whitespace-only scopeId", () => {
		expect(() =>
			normalizeScope({ scopeType: "tenant", scopeId: "   " }),
		).toThrow("Invalid permission scope.");
	});

	it("throws for org scope with empty scopeId", () => {
		expect(() => normalizeScope({ scopeType: "org", scopeId: "" })).toThrow(
			"Invalid permission scope.",
		);
	});

	it("throws for org scope with undefined scopeId", () => {
		expect(() => normalizeScope({ scopeType: "org" })).toThrow(
			"Invalid permission scope.",
		);
	});
});
