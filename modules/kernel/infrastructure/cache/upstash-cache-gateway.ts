import "server-only";

import type { Redis } from "@upstash/redis";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { CachePolicy } from "@/modules/kernel/application/ports/cache-policy";
import { getRequestContext } from "@/modules/kernel/observability/context";
import { createLogger } from "@/modules/kernel/observability/logger";

const logger = createLogger("cache-gateway");

interface CacheLogParams {
	event: string;
	key: string;
	policy: string;
	ttlSeconds?: number;
	hit?: boolean;
	error?: string;
}

function logCacheOperation(params: CacheLogParams): void {
	const correlationId = getRequestContext()?.requestId;
	const { event, error, ...rest } = params;

	if (error) {
		logger.warn({ event, correlationId, error, details: rest });
	} else {
		logger.info({ event, correlationId, details: rest });
	}
}

interface CacheOperationContext {
	key: string;
	policyName: string;
	ttlSeconds: number;
}

function buildCacheContext<TParams, TValue>(
	policy: CachePolicy<TParams, TValue>,
	params: TParams,
): CacheOperationContext {
	return {
		key: policy.buildKey(params),
		policyName: policy.name,
		ttlSeconds: policy.ttlSeconds,
	};
}

async function executeCacheGet<TParams, TValue>(
	redis: Redis,
	policy: CachePolicy<TParams, TValue>,
	params: TParams,
): Promise<TValue | null> {
	const context = buildCacheContext(policy, params);

	try {
		const value = await redis.get<unknown>(context.key);
		const parseResult = value !== null ? policy.schema.safeParse(value) : null;
		const hit = parseResult?.success ?? false;

		logCacheOperation({
			event: "cache.get",
			key: context.key,
			hit,
			ttlSeconds: context.ttlSeconds,
			policy: context.policyName,
		});

		if (parseResult?.success) {
			return parseResult.data;
		}
		return null;
	} catch (error) {
		logCacheOperation({
			event: "cache.get_failed",
			key: context.key,
			hit: false,
			ttlSeconds: context.ttlSeconds,
			policy: context.policyName,
			error: error instanceof Error ? error.message : String(error),
		});
		return null;
	}
}

async function executeCacheSet<TParams, TValue>(
	redis: Redis,
	policy: CachePolicy<TParams, TValue>,
	params: TParams,
	value: TValue,
): Promise<void> {
	if (policy.shouldCache && !policy.shouldCache(value)) {
		return;
	}
	const context = buildCacheContext(policy, params);

	try {
		await redis.set(context.key, value, { ex: context.ttlSeconds });
		logCacheOperation({
			event: "cache.set",
			key: context.key,
			ttlSeconds: context.ttlSeconds,
			policy: context.policyName,
		});
	} catch (error) {
		logCacheOperation({
			event: "cache.set_failed",
			key: context.key,
			ttlSeconds: context.ttlSeconds,
			policy: context.policyName,
			error: error instanceof Error ? error.message : String(error),
		});
	}
}

async function executeCacheDelete<TParams, TValue>(
	redis: Redis,
	policy: CachePolicy<TParams, TValue>,
	params: TParams,
): Promise<void> {
	const context = buildCacheContext(policy, params);

	try {
		const deleted = await redis.del(context.key);
		logCacheOperation({
			event: "cache.delete",
			key: context.key,
			policy: context.policyName,
			ttlSeconds: context.ttlSeconds,
			hit: deleted > 0,
		});
	} catch (error) {
		logCacheOperation({
			event: "cache.delete_failed",
			key: context.key,
			policy: context.policyName,
			error: error instanceof Error ? error.message : String(error),
		});
	}
}

export function createUpstashCacheGateway(redis: Redis): CacheGateway {
	return {
		get<TParams, TValue>(
			policy: CachePolicy<TParams, TValue>,
			params: TParams,
		): Promise<TValue | null> {
			return executeCacheGet(redis, policy, params);
		},
		set<TParams, TValue>(
			policy: CachePolicy<TParams, TValue>,
			params: TParams,
			value: TValue,
		): Promise<void> {
			return executeCacheSet(redis, policy, params, value);
		},
		delete<TParams, TValue>(
			policy: CachePolicy<TParams, TValue>,
			params: TParams,
		): Promise<void> {
			return executeCacheDelete(redis, policy, params);
		},
	};
}
