import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { UserId } from "@/modules/kernel/domain";
import type { AdminPermission } from "../../domain";
import {
	type AdminPermissionsCacheParams,
	adminPermissionsCachePolicy,
} from "./admin-permissions-cache-policy";

export interface AdminPermissionCacheManager {
	invalidateUserPermissions: (userId: UserId) => Promise<void>;
	setUserPermissions: (
		params: AdminPermissionsCacheParams,
		permissions: AdminPermission[],
	) => Promise<void>;
}

export interface AdminPermissionCacheManagerDependencies {
	cacheGateway: CacheGateway;
}

export function createAdminPermissionCacheManager(
	dependencies: AdminPermissionCacheManagerDependencies,
): AdminPermissionCacheManager {
	const { cacheGateway } = dependencies;

	return {
		async invalidateUserPermissions(userId: UserId): Promise<void> {
			await cacheGateway.delete(adminPermissionsCachePolicy, { userId });
		},
		async setUserPermissions(
			params: AdminPermissionsCacheParams,
			permissions: AdminPermission[],
		): Promise<void> {
			await cacheGateway.set(adminPermissionsCachePolicy, params, permissions);
		},
	};
}
