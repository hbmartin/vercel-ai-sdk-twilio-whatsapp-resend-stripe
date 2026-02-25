import type { AdminOverride } from "@/modules/admin/domain";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import { PERMISSION_KEYS } from "../../domain";
import { adminOverrideCachePolicy } from "../cache/admin-override-cache-policy";
import type { createAssertPermission } from "./assert-permission";

export interface ReleaseAdminOverrideDependencies {
	cacheGateway: CacheGateway;
	assertPermission: ReturnType<typeof createAssertPermission>;
}

export function createReleaseAdminOverride(
	dependencies: ReleaseAdminOverrideDependencies,
) {
	return async function releaseAdminOverride(
		params: AdminOverride.Release.Params,
	): Promise<AdminOverride.Release.Result> {
		await dependencies.assertPermission({
			actorUserId: params.adminId,
			permissionKey: PERMISSION_KEYS.MESSAGES_WRITE,
		});

		const existingOverride = await dependencies.cacheGateway.get(
			adminOverrideCachePolicy,
			{ chatId: params.chatId },
		);

		if (existingOverride === null) {
			return { released: true };
		}

		if (existingOverride.adminId !== params.adminId) {
			return { released: false };
		}

		await dependencies.cacheGateway.delete(adminOverrideCachePolicy, {
			chatId: params.chatId,
		});

		return { released: true };
	};
}
