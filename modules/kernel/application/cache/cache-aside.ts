import { createLogger } from "@/modules/kernel/observability";
import type { CacheGateway } from "../ports/cache-gateway";
import type { CachePolicy } from "../ports/cache-policy";

const logger = createLogger("cache-aside");

interface CacheAsideParams<TParams, TValue> {
	cacheGateway: CacheGateway;
	policy: CachePolicy<TParams, TValue>;
	params: TParams;
	loader: () => Promise<TValue | null>;
}

/**
 * Implements the cache-aside (lazy loading) pattern.
 *
 * 1. Check cache for existing value
 * 2. If hit, return cached value
 * 3. If miss, call loader to fetch from source
 * 4. If shouldCache passes, store in cache
 * 5. Return the value
 */
export async function cacheAside<TParams, TValue>({
	cacheGateway,
	policy,
	params,
	loader,
}: CacheAsideParams<TParams, TValue>): Promise<TValue | null> {
	try {
		const cached = await cacheGateway.get(policy, params);
		if (cached !== null) {
			return cached;
		}
	} catch {
		// Cache read failure is non-fatal; fall through to loader
	}

	const value = await loader();
	const shouldCache = policy.shouldCache
		? policy.shouldCache(value)
		: value !== null && value !== undefined;

	if (shouldCache && value !== null && value !== undefined) {
		try {
			await cacheGateway.set(policy, params, value);
		} catch (error) {
			logger.warn({
				event: "cache.write_failed",
				details: {
					policy: policy.name,
					params,
					error: error instanceof Error ? error.message : String(error),
				},
			});
		}
	}

	return value;
}
