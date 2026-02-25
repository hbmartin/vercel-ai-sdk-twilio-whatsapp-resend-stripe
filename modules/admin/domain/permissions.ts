import { isRecord } from "@/modules/kernel";
import type { UserId } from "@/modules/kernel/domain";
import {
	InvalidPermissionKeyError,
	InvalidPermissionScopeError,
	PermissionConfigurationError,
} from "./errors";
import {
	type AdminPermission,
	PERMISSION_KEYS,
	PERMISSION_RESOURCES,
	type PermissionKey,
	type PermissionResource,
	type PermissionScope,
	type PermissionScopeParams,
	SCOPE_TYPES,
	type ScopeType,
} from "./permission-types";

export {
	type AdminPermission,
	adminPermissionSchema,
	type CriticalPermission,
	criticalPermissionSchema,
	isCriticalPermission,
	PERMISSION_KEYS,
	PERMISSION_RESOURCES,
	type PermissionKey,
	type PermissionResource,
	type PermissionScope,
	type PermissionScopeParams,
	permissionKeySchema,
	permissionScopeSchema,
	SCOPE_TYPES,
	type ScopeType,
} from "./permission-types";

const PERMISSION_KEY_SET = new Set<string>(Object.values(PERMISSION_KEYS));

const SCOPE_TYPE_SET = new Set<string>(Object.values(SCOPE_TYPES));

export interface AdminPermissionAssignment extends AdminPermission {
	id: string;
	userId: UserId;
	grantedAt: Date;
	grantedBy?: UserId | undefined;
}

export const PERMISSION_IMPLIES: Record<
	PermissionKey,
	readonly PermissionKey[]
> = {
	[PERMISSION_KEYS.ACCESS_READ]: [],
	[PERMISSION_KEYS.ACCESS_WRITE]: [PERMISSION_KEYS.ACCESS_READ],
	[PERMISSION_KEYS.AUDIT_READ]: [],
	[PERMISSION_KEYS.INTRODUCTIONS_READ]: [],
	[PERMISSION_KEYS.INTRODUCTIONS_WRITE]: [PERMISSION_KEYS.INTRODUCTIONS_READ],
	[PERMISSION_KEYS.INVITES_READ]: [],
	[PERMISSION_KEYS.INVITES_WRITE]: [PERMISSION_KEYS.INVITES_READ],
	[PERMISSION_KEYS.MESSAGES_READ]: [],
	[PERMISSION_KEYS.MESSAGES_WRITE]: [PERMISSION_KEYS.MESSAGES_READ],
	[PERMISSION_KEYS.EVENTS_READ]: [],
	[PERMISSION_KEYS.EVENTS_WRITE]: [PERMISSION_KEYS.EVENTS_READ],
	[PERMISSION_KEYS.SUBSCRIPTIONS_READ]: [],
	[PERMISSION_KEYS.TEMPLATES_READ]: [],
	[PERMISSION_KEYS.TEMPLATES_WRITE]: [PERMISSION_KEYS.TEMPLATES_READ],
	[PERMISSION_KEYS.USERS_READ]: [],
	[PERMISSION_KEYS.USERS_WRITE]: [PERMISSION_KEYS.USERS_READ],
};

/**
 * Precomputed reverse lookup: maps each implied permission to its unique implier.
 * Built at module initialization with validation that no permission has multiple impliers.
 */
function buildPermissionImpliedByMap(): Partial<
	Record<PermissionKey, PermissionKey>
> {
	const impliedBy: Partial<Record<PermissionKey, PermissionKey>> = {};

	for (const [implier, impliedList] of Object.entries(PERMISSION_IMPLIES)) {
		for (const implied of impliedList) {
			if (impliedBy[implied] !== undefined) {
				throw new PermissionConfigurationError(
					`Permission ${implied} is implied by multiple permissions: ${impliedBy[implied]} and ${implier}`,
					{
						permissionKey: implied,
						existingImplier: impliedBy[implied],
						newImplier: implier,
					},
				);
			}
			impliedBy[implied] = implier as PermissionKey;
		}
	}

	return impliedBy;
}

export const PERMISSION_IMPLIED_BY = buildPermissionImpliedByMap();

/**
 * Returns the permission that implies the given permission, if any.
 * For example, USERS_WRITE implies USERS_READ, so getImplyingPermission(USERS_READ) returns USERS_WRITE.
 */
export function getImplyingPermission(
	permissionKey: PermissionKey,
): PermissionKey | undefined {
	return PERMISSION_IMPLIED_BY[permissionKey];
}

export function isValidPermissionKey(value: string): value is PermissionKey {
	return PERMISSION_KEY_SET.has(value);
}

export function parsePermissionKey(value: string): PermissionKey {
	if (!isValidPermissionKey(value)) {
		throw new InvalidPermissionKeyError(value);
	}
	return value;
}

const PERMISSION_RESOURCE_SET = new Set<string>(PERMISSION_RESOURCES);

function isPermissionResource(value: string): value is PermissionResource {
	return PERMISSION_RESOURCE_SET.has(value);
}

export function getPermissionResource(key: PermissionKey): PermissionResource {
	const parts = key.split(":");
	const resource = parts[1];

	if (resource === undefined || !isPermissionResource(resource)) {
		throw new InvalidPermissionKeyError(key);
	}

	return resource;
}

export function isScopeType(value: string): value is ScopeType {
	return SCOPE_TYPE_SET.has(value);
}

export function normalizeScope(
	params: PermissionScopeParams = {},
): PermissionScope {
	const scopeType = params.scopeType ?? SCOPE_TYPES.GLOBAL;

	if (scopeType === SCOPE_TYPES.GLOBAL) {
		if (params.scopeId !== undefined) {
			throw new InvalidPermissionScopeError(scopeType, params.scopeId);
		}
		return { scopeType: SCOPE_TYPES.GLOBAL };
	}

	if (scopeType === SCOPE_TYPES.TENANT || scopeType === SCOPE_TYPES.ORG) {
		const scopeId = params.scopeId?.trim();
		if (!scopeId) {
			throw new InvalidPermissionScopeError(scopeType, params.scopeId);
		}
		return { scopeType, scopeId };
	}

	throw new InvalidPermissionScopeError(params.scopeType, params.scopeId);
}

export function isPermissionScope(value: unknown): value is PermissionScope {
	if (!isRecord(value)) {
		return false;
	}

	const scopeType = value["scopeType"];
	const scopeId = value["scopeId"];

	if (scopeType === SCOPE_TYPES.GLOBAL) {
		return scopeId === undefined;
	}

	if (scopeType === SCOPE_TYPES.TENANT || scopeType === SCOPE_TYPES.ORG) {
		return typeof scopeId === "string" && scopeId.trim().length > 0;
	}

	return false;
}

export function isAdminPermission(value: unknown): value is AdminPermission {
	if (!isRecord(value)) {
		return false;
	}

	const permissionKey = value["permissionKey"];
	if (
		typeof permissionKey !== "string" ||
		!isValidPermissionKey(permissionKey)
	) {
		return false;
	}

	return isPermissionScope(value["scope"]);
}

function buildScopeKey(scope: PermissionScope): string {
	if (scope.scopeType === SCOPE_TYPES.GLOBAL) {
		return SCOPE_TYPES.GLOBAL;
	}
	return `${scope.scopeType}:${scope.scopeId}`;
}

export function isSameScope(
	left: PermissionScope,
	right: PermissionScope,
): boolean {
	return buildScopeKey(left) === buildScopeKey(right);
}

export function doesScopeCover(
	holderScope: PermissionScope,
	requiredScope: PermissionScope,
): boolean {
	if (requiredScope.scopeType === SCOPE_TYPES.GLOBAL) {
		return holderScope.scopeType === SCOPE_TYPES.GLOBAL;
	}

	if (holderScope.scopeType === SCOPE_TYPES.GLOBAL) {
		return true;
	}

	return (
		holderScope.scopeType === requiredScope.scopeType &&
		holderScope.scopeId === requiredScope.scopeId
	);
}

export function expandPermissions(
	permissions: AdminPermission[],
): AdminPermission[] {
	const expanded: AdminPermission[] = [];
	const seen = new Set<string>();

	const addPermission = (
		permissionKey: PermissionKey,
		scope: PermissionScope,
	) => {
		const key = `${permissionKey}:${buildScopeKey(scope)}`;
		if (seen.has(key)) {
			return;
		}
		seen.add(key);
		expanded.push({ permissionKey, scope });
	};

	for (const permission of permissions) {
		addPermission(permission.permissionKey, permission.scope);
		const implied = PERMISSION_IMPLIES[permission.permissionKey] ?? [];
		for (const impliedKey of implied) {
			addPermission(impliedKey, permission.scope);
		}
	}

	return expanded;
}

export function hasPermission(
	permissions: AdminPermission[],
	requiredKey: PermissionKey,
	requiredScope: PermissionScope,
): boolean {
	return permissions.some(
		(permission) =>
			permission.permissionKey === requiredKey &&
			doesScopeCover(permission.scope, requiredScope),
	);
}
