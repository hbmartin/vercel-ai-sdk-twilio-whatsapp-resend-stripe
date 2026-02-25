import type { UserId } from "@/modules/kernel/domain";
import {
	type AdminPermission,
	hasPermission,
	normalizeScope,
	PermissionDeniedError,
	type PermissionKey,
	type PermissionScopeParams,
} from "../../domain";

export namespace AssertPermission {
	export interface Params {
		actorUserId: UserId;
		permissionKey: PermissionKey;
		scope?: PermissionScopeParams | undefined;
	}
}

export interface AssertPermissionDependencies {
	getActorPermissions: (params: {
		userId: UserId;
	}) => Promise<AdminPermission[]>;
}

export function createAssertPermission(
	dependencies: AssertPermissionDependencies,
) {
	return async function assertPermission(
		params: AssertPermission.Params,
	): Promise<void> {
		const scope = normalizeScope(params.scope);
		const permissions = await dependencies.getActorPermissions({
			userId: params.actorUserId,
		});

		if (!hasPermission(permissions, params.permissionKey, scope)) {
			throw new PermissionDeniedError({
				actorUserId: params.actorUserId,
				permissionKey: params.permissionKey,
				scope,
			});
		}
	};
}
