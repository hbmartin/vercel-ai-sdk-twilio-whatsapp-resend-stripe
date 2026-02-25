import "server-only";

import type { Redis } from "@upstash/redis";
import { getRedisClient } from "@/modules/kernel/infrastructure/redis";
import { WHATSAPP_LIMITS } from "@/modules/whatsapp/config";
import { UpstashRateLimitAdapter } from "./adapters/rate-limit-adapter";
import type { RateLimitPort, RateLimitResult } from "./ports";

// ============================================================================
// Factory Functions (pure adapter creation, no environment detection)
// ============================================================================

/**
 * Create an Upstash-backed WhatsApp rate limiter adapter.
 * @param redis - Upstash Redis client instance
 */
export function createWhatsAppRateLimitAdapter(redis: Redis): RateLimitPort {
	return new UpstashRateLimitAdapter(redis, {
		requests: WHATSAPP_LIMITS.senderRateLimitPerSecond,
		window: "1 s", // 80 RPS (WHATSAPP_LIMITS.senderRateLimitPerSecond)
		prefix: "whatsapp",
		analytics: false,
	});
}

/**
 * Create a passthrough rate limiter for local development.
 * Always allows requests - should NOT be used in production.
 */
function createDevPassthroughRateLimiter(): RateLimitPort {
	const allowResult: RateLimitResult = {
		success: true,
		remaining: Number.MAX_SAFE_INTEGER,
		reset: Date.now() + 1000,
	};
	return {
		limit: () => Promise.resolve(allowResult),
		blockUntil: () => Promise.resolve(allowResult),
	};
}

// ============================================================================
// Singleton Getters (environment-specific selection)
// ============================================================================

let whatsappRateLimitInstance: RateLimitPort | undefined;
let whatsappRateLimitInitPromise: Promise<RateLimitPort> | undefined;

/**
 * Get the WhatsApp rate limiter instance.
 * Thread-safe: uses promise guard to prevent race conditions during initialization.
 */
// biome-ignore lint/suspicious/useAwait: async required for promise guard pattern
export async function getWhatsAppRateLimiter(): Promise<RateLimitPort> {
	// Fast path: instance already initialized
	if (whatsappRateLimitInstance !== undefined) {
		return whatsappRateLimitInstance;
	}

	// Initialization in progress: await existing promise
	if (whatsappRateLimitInitPromise !== undefined) {
		return whatsappRateLimitInitPromise;
	}

	// Start initialization with promise guard
	// biome-ignore lint/suspicious/useAwait: wraps sync code in promise for concurrency guard
	whatsappRateLimitInitPromise = (async () => {
		const redis = getRedisClient();
		whatsappRateLimitInstance = redis
			? createWhatsAppRateLimitAdapter(redis)
			: createDevPassthroughRateLimiter();
		return whatsappRateLimitInstance;
	})();

	// Clear promise on completion (success or failure) to allow retry on transient errors
	whatsappRateLimitInitPromise = whatsappRateLimitInitPromise.finally(() => {
		whatsappRateLimitInitPromise = undefined;
	});

	return whatsappRateLimitInitPromise;
}
