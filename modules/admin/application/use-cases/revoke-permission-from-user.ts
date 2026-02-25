import type { UserId } from "@/modules/kernel/domain";
import {
	CannotRevokeLastAccessManagerError,
	isCriticalPermission,
	normalizeScope,
	PERMISSION_KEYS,
	type PermissionKey,
	type PermissionScopeParams,
} from "../../domain";
import type { AdminPermissionCacheManager } from "../cache/admin-permissions-cache-manager";
import type {
	AdminPermissionRepository,
	RevokeIfNotLastResult,
} from "../ports/admin-permission-repository";
import type { AssertPermission } from "./assert-permission";

export namespace RevokePermissionFromUser {
	export interface Params {
		actorUserId: UserId;
		targetUserId: UserId;
		permissionKey: PermissionKey;
		scope?: PermissionScopeParams | undefined;
	}

	export interface Result {
		revoked: boolean;
	}
}

export interface RevokePermissionFromUserDependencies {
	permissionRepository: AdminPermissionRepository;
	cacheManager: AdminPermissionCacheManager;
	assertPermission: (params: AssertPermission.Params) => Promise<void>;
}

export function createRevokePermissionFromUser(
	dependencies: RevokePermissionFromUserDependencies,
) {
	return async function revokePermissionFromUser(
		params: RevokePermissionFromUser.Params,
	): Promise<RevokePermissionFromUser.Result> {
		const scope = normalizeScope(params.scope);

		await dependencies.assertPermission({
			actorUserId: params.actorUserId,
			permissionKey: PERMISSION_KEYS.ACCESS_WRITE,
			scope,
		});

		const revokeParams = {
			userId: params.targetUserId,
			permissionKey: params.permissionKey,
			scope,
			revokedBy: params.actorUserId,
		};

		if (isCriticalPermission(params.permissionKey)) {
			const result: RevokeIfNotLastResult =
				await dependencies.permissionRepository.revokeIfNotLastHolder(
					revokeParams,
				);

			switch (result.outcome) {
				case "is_last_holder":
					throw new CannotRevokeLastAccessManagerError(
						params.permissionKey,
						scope,
					);
				case "revoked":
					await dependencies.cacheManager.invalidateUserPermissions(
						params.targetUserId,
					);
					return { revoked: true };
				case "not_found":
					// Permission was already absent; treat as idempotent no-op
					return { revoked: false };
			}
		}

		const revoked =
			await dependencies.permissionRepository.revokePermission(revokeParams);

		if (revoked) {
			await dependencies.cacheManager.invalidateUserPermissions(
				params.targetUserId,
			);
		}

		return { revoked };
	};
}
