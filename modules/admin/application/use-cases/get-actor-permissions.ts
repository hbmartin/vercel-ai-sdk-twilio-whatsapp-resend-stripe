import { cacheAside } from "@/modules/kernel/application/cache/cache-aside";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { AdminPermission } from "../../domain";
import { expandPermissions } from "../../domain";
import {
	type AdminPermissionsCacheParams,
	adminPermissionsCachePolicy,
} from "../cache/admin-permissions-cache-policy";
import type { AdminPermissionRepository } from "../ports/admin-permission-repository";

export namespace GetActorPermissions {
	export interface Params extends AdminPermissionsCacheParams {}
}

export interface GetActorPermissionsDependencies {
	permissionRepository: AdminPermissionRepository;
	cacheGateway: CacheGateway;
}

export function createGetActorPermissions(
	dependencies: GetActorPermissionsDependencies,
) {
	return async function getActorPermissions(
		params: GetActorPermissions.Params,
	): Promise<AdminPermission[]> {
		const explicitPermissions =
			(await cacheAside({
				cacheGateway: dependencies.cacheGateway,
				policy: adminPermissionsCachePolicy,
				params,
				loader: async () => {
					const assignments =
						await dependencies.permissionRepository.listActivePermissionsByUser(
							params.userId,
						);
					return assignments.map((assignment) => ({
						permissionKey: assignment.permissionKey,
						scope: assignment.scope,
					}));
				},
			})) ?? [];

		return expandPermissions(explicitPermissions);
	};
}
