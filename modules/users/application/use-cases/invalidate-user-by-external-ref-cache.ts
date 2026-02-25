import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import { createLogger } from "@/modules/kernel/observability";
import {
	type UserByExternalRefCacheParams,
	userByExternalRefCachePolicy,
} from "../cache/user-by-external-ref-cache-policy";

export namespace InvalidateUserByExternalRefCache {
	export interface Params extends UserByExternalRefCacheParams {}
}

export interface InvalidateUserByExternalRefCacheDependencies {
	cacheGateway: CacheGateway;
}

const logger = createLogger("users.invalidate_user_by_external_ref_cache");

export function createInvalidateUserByExternalRefCache(
	dependencies: InvalidateUserByExternalRefCacheDependencies,
) {
	return async function invalidateUserByExternalRefCache(
		params: InvalidateUserByExternalRefCache.Params,
	): Promise<void> {
		try {
			await dependencies.cacheGateway.delete(userByExternalRefCachePolicy, {
				externalSource: params.externalSource,
				externalRef: params.externalRef,
			});
		} catch (error) {
			logger.warn({
				event: "users.invalidate_user_by_external_ref_cache.failed",
				details: {
					externalSource: params.externalSource,
					externalRef: params.externalRef,
					error: error instanceof Error ? error.message : String(error),
				},
			});
		}
	};
}
