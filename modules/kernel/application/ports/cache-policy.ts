import type { z } from "zod";

/**
 * CachePolicy defines the caching behavior for a specific domain entity or query.
 * Policies encapsulate key generation, TTL, and value validation - keeping cache
 * logic decoupled from the underlying cache implementation.
 *
 * @template TParams - Parameters used to build the cache key
 * @template TValue - The type of value being cached
 */
export interface CachePolicy<TParams, TValue> {
	/** Human-readable policy name for logging/metrics */
	name: string;

	/** Time-to-live in seconds */
	ttlSeconds: number;

	/** Build a cache key from the params */
	buildKey: (params: TParams) => string;

	/** Zod schema to validate cached values (protects against stale schema) */
	schema: z.ZodType<TValue>;

	/** Optional predicate to determine if a value should be cached */
	shouldCache?: (value: TValue | null) => boolean;
}
