import type { UserId } from "@/modules/kernel/domain";
import type { User } from "@/modules/users";
import {
	type AdminPermissionAssignment,
	ExternalUserPermissionForbiddenError,
	normalizeScope,
	PERMISSION_KEYS,
	type PermissionKey,
	type PermissionScopeParams,
} from "../../domain";
import type { AdminPermissionCacheManager } from "../cache/admin-permissions-cache-manager";
import type { AdminPermissionRepository } from "../ports/admin-permission-repository";
import type { AssertPermission } from "./assert-permission";

export namespace GrantPermissionToUser {
	export interface Params {
		actorUserId: UserId;
		targetUserId: UserId;
		permissionKey: PermissionKey;
		scope?: PermissionScopeParams | undefined;
	}

	export interface Result {
		assignment: AdminPermissionAssignment;
		wasCreated: boolean;
	}
}

export interface GrantPermissionToUserDependencies {
	permissionRepository: AdminPermissionRepository;
	cacheManager: AdminPermissionCacheManager;
	assertPermission: (params: AssertPermission.Params) => Promise<void>;
	getUserById: (params: { id: UserId }) => Promise<User | undefined>;
}

export function createGrantPermissionToUser(
	dependencies: GrantPermissionToUserDependencies,
) {
	return async function grantPermissionToUser(
		params: GrantPermissionToUser.Params,
	): Promise<GrantPermissionToUser.Result> {
		const scope = normalizeScope(params.scope);

		await dependencies.assertPermission({
			actorUserId: params.actorUserId,
			permissionKey: PERMISSION_KEYS.ACCESS_WRITE,
			scope,
		});

		const targetUser = await dependencies.getUserById({
			id: params.targetUserId,
		});

		if (targetUser?.kind !== "internal") {
			throw new ExternalUserPermissionForbiddenError(params.targetUserId);
		}

		const result = await dependencies.permissionRepository.grantPermission({
			userId: params.targetUserId,
			permissionKey: params.permissionKey,
			scope,
			grantedBy: params.actorUserId,
		});

		if (result.wasCreated) {
			await dependencies.cacheManager.invalidateUserPermissions(
				params.targetUserId,
			);
		}

		return result;
	};
}
