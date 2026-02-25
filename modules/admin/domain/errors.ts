import type { ChatId, UserId } from "@/modules/kernel/domain";
import { AppError } from "@/modules/kernel/domain";
import type { PermissionKey, PermissionScope } from "./permission-types";

interface PermissionScopeDetails {
	scopeType: PermissionScope["scopeType"];
	scopeId?: string | undefined;
}

function getScopeDetails(
	scope: PermissionScope | undefined,
): PermissionScopeDetails | undefined {
	if (!scope) {
		return;
	}
	if (scope.scopeType === "global") {
		return { scopeType: scope.scopeType };
	}
	return { scopeType: scope.scopeType, scopeId: scope.scopeId };
}

export class PermissionDeniedError extends AppError {
	constructor(params: {
		actorUserId: UserId;
		permissionKey: PermissionKey;
		scope?: PermissionScope | undefined;
	}) {
		super({
			code: "forbidden:api",
			message: "Permission denied.",
			category: "forbidden",
			details: {
				actorUserId: params.actorUserId,
				permissionKey: params.permissionKey,
				scope: getScopeDetails(params.scope),
			},
		});
		this.name = "PermissionDeniedError";
	}
}

export class InvalidPermissionKeyError extends AppError {
	constructor(permissionKey: string) {
		super({
			code: "bad_request:api",
			message: "Invalid permission key.",
			category: "bad_request",
			details: { permissionKey },
		});
		this.name = "InvalidPermissionKeyError";
	}
}

export class InvalidPermissionScopeError extends AppError {
	constructor(scopeType: string | undefined, scopeId: string | undefined) {
		super({
			code: "bad_request:api",
			message: "Invalid permission scope.",
			category: "bad_request",
			details: { scopeType, scopeId },
		});
		this.name = "InvalidPermissionScopeError";
	}
}

export class CannotRevokeLastAccessManagerError extends AppError {
	constructor(
		permissionKey: PermissionKey,
		scope?: PermissionScope | undefined,
	) {
		super({
			code: "forbidden:api",
			message: "Cannot revoke the last access manager permission.",
			category: "forbidden",
			details: {
				permissionKey,
				scope: getScopeDetails(scope),
			},
		});
		this.name = "CannotRevokeLastAccessManagerError";
	}
}

export class BootstrapRefusedError extends AppError {
	constructor(userCount: number) {
		super({
			code: "bad_request:api",
			message: "Bootstrap refused because users already exist.",
			category: "bad_request",
			details: { userCount },
		});
		this.name = "BootstrapRefusedError";
	}
}

export class PermissionConfigurationError extends AppError {
	constructor(message: string, details?: Record<string, unknown>) {
		super({
			code: "system:permission_configuration",
			message,
			category: "system",
			details,
		});
		this.name = "PermissionConfigurationError";
	}
}

export class ExternalUserPermissionForbiddenError extends AppError {
	constructor(userId: UserId) {
		super({
			code: "admin.permissions.external_user_forbidden",
			message: "External users cannot be assigned permissions",
			category: "forbidden",
			details: { userId },
		});
		this.name = "ExternalUserPermissionForbiddenError";
	}
}

export class AdminOverrideReleaseFailedError extends AppError {
	constructor(chatId: ChatId) {
		super({
			code: "admin.override_release_failed",
			message: "Override was not released",
			category: "system",
			details: { chatId },
		});
		this.name = "AdminOverrideReleaseFailedError";
	}
}
