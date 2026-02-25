import { z } from "zod";

type PermissionDomain = "admin";

export const PERMISSION_RESOURCES = [
	"access",
	"audit",
	"introductions",
	"invites",
	"messages",
	"events",
	"subscriptions",
	"templates",
	"users",
] as const;

export type PermissionResource = (typeof PERMISSION_RESOURCES)[number];

type PermissionAction = "read" | "write";

type PermissionString =
	`${PermissionDomain}:${PermissionResource}:${PermissionAction}`;

export const PERMISSION_KEYS = {
	ACCESS_READ: "admin:access:read",
	ACCESS_WRITE: "admin:access:write",
	AUDIT_READ: "admin:audit:read",
	INTRODUCTIONS_READ: "admin:introductions:read",
	INTRODUCTIONS_WRITE: "admin:introductions:write",
	INVITES_READ: "admin:invites:read",
	INVITES_WRITE: "admin:invites:write",
	MESSAGES_READ: "admin:messages:read",
	MESSAGES_WRITE: "admin:messages:write",
	EVENTS_READ: "admin:events:read",
	EVENTS_WRITE: "admin:events:write",
	SUBSCRIPTIONS_READ: "admin:subscriptions:read",
	TEMPLATES_READ: "admin:templates:read",
	TEMPLATES_WRITE: "admin:templates:write",
	USERS_READ: "admin:users:read",
	USERS_WRITE: "admin:users:write",
} as const satisfies Record<string, PermissionString>;

export type PermissionKey =
	(typeof PERMISSION_KEYS)[keyof typeof PERMISSION_KEYS];

export const SCOPE_TYPES = {
	GLOBAL: "global",
	TENANT: "tenant",
	ORG: "org",
} as const;

export type ScopeType = (typeof SCOPE_TYPES)[keyof typeof SCOPE_TYPES];

export type PermissionScope =
	| { scopeType: "global" }
	| { scopeType: "tenant"; scopeId: string }
	| { scopeType: "org"; scopeId: string };

export interface PermissionScopeParams {
	scopeType?: ScopeType | undefined;
	scopeId?: string | undefined;
}

export interface AdminPermission {
	permissionKey: PermissionKey;
	scope: PermissionScope;
}

/** Zod schema for PermissionKey validation */
export const permissionKeySchema = z.nativeEnum(PERMISSION_KEYS);

/** Zod schema for PermissionScope validation */
export const permissionScopeSchema = z.discriminatedUnion("scopeType", [
	z.object({ scopeType: z.literal("global") }),
	z.object({ scopeType: z.literal("tenant"), scopeId: z.string().min(1) }),
	z.object({ scopeType: z.literal("org"), scopeId: z.string().min(1) }),
]);

/** Zod schema for AdminPermission validation */
export const adminPermissionSchema = z.object({
	permissionKey: permissionKeySchema,
	scope: permissionScopeSchema,
});

/**
 * Zod schema for critical permissions that cannot be revoked if doing so would
 * leave no holders. These are the permissions that control access to the admin
 * panel itself.
 */
export const criticalPermissionSchema = z.enum([
	PERMISSION_KEYS.ACCESS_READ,
	PERMISSION_KEYS.ACCESS_WRITE,
]);

export type CriticalPermission = z.infer<typeof criticalPermissionSchema>;

export function isCriticalPermission(
	permission: PermissionKey,
): permission is CriticalPermission {
	return criticalPermissionSchema.safeParse(permission).success;
}
