import type { AdminOverride } from "@/modules/admin/domain";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import { adminOverrideCachePolicy } from "../cache/admin-override-cache-policy";

export interface CheckAdminOverrideActiveDependencies {
	cacheGateway: CacheGateway;
}

export function createCheckAdminOverrideActive(
	dependencies: CheckAdminOverrideActiveDependencies,
) {
	return async function checkAdminOverrideActive(
		params: AdminOverride.CheckActive.Params,
	): Promise<AdminOverride.CheckActive.Result> {
		const override = await dependencies.cacheGateway.get(
			adminOverrideCachePolicy,
			{ chatId: params.chatId },
		);

		return { isActive: override !== null };
	};
}
