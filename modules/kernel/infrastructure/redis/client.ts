import "server-only";

import { Redis } from "@upstash/redis";
import { getRedisConfig } from "@/modules/kernel/config/redis";

let redisClient: Redis | null = null;

/**
 * Get or create the Upstash Redis client singleton.
 * Uses REST-based client for edge/serverless compatibility.
 * @returns Redis client instance or null if not configured
 */
export function getRedisClient(): Redis | null {
	if (redisClient) {
		return redisClient;
	}

	const config = getRedisConfig();
	if (!config.isConfigured) {
		return null;
	}

	redisClient = new Redis({
		url: config.restUrl,
		token: config.restToken,
	});

	return redisClient;
}
