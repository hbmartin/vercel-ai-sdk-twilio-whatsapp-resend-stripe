import type { AdminOverride } from "@/modules/admin/domain";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { UserId } from "@/modules/kernel/domain";
import { PERMISSION_KEYS } from "../../domain";
import { adminOverrideCachePolicy } from "../cache/admin-override-cache-policy";
import type { createAssertPermission } from "./assert-permission";

export namespace GetAdminOverrideStatus {
	export interface Params extends AdminOverride.GetStatus.Params {
		actorUserId: UserId;
	}
}

export interface GetAdminOverrideStatusDependencies {
	cacheGateway: CacheGateway;
	assertPermission: ReturnType<typeof createAssertPermission>;
}

export function createGetAdminOverrideStatus(
	dependencies: GetAdminOverrideStatusDependencies,
) {
	return async function getAdminOverrideStatus(
		params: GetAdminOverrideStatus.Params,
	): Promise<AdminOverride.GetStatus.Result> {
		await dependencies.assertPermission({
			actorUserId: params.actorUserId,
			permissionKey: PERMISSION_KEYS.MESSAGES_READ,
		});

		return dependencies.cacheGateway.get(adminOverrideCachePolicy, {
			chatId: params.chatId,
		});
	};
}
