import type { Redis } from "@upstash/redis";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import { ConfigurationError } from "@/modules/kernel/domain";
import { getRedisClient } from "@/modules/kernel/infrastructure/redis";
import { createUpstashCacheGateway } from "./upstash-cache-gateway";

interface CacheGatewayOptions {
	redis?: Redis | null;
}

/**
 * Create a CacheGateway instance.
 */
export function createCacheGateway(
	options: CacheGatewayOptions = {},
): CacheGateway {
	const redis = options.redis ?? getRedisClient();

	if (redis) {
		return createUpstashCacheGateway(redis);
	}

	throw new ConfigurationError(
		"Redis cache is required. Configure KV_REST_API_URL and KV_REST_API_TOKEN, or inject a CacheGateway in tests.",
		{ missingEnvVars: ["KV_REST_API_URL", "KV_REST_API_TOKEN"] },
	);
}

export { createUpstashCacheGateway } from "./upstash-cache-gateway";
