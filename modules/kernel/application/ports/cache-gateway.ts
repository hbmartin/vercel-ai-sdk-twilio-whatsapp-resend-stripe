import type { CachePolicy } from "./cache-policy";

/**
 * CacheGateway port - abstracts over cache storage implementations.
 * Works with CachePolicy to provide type-safe, policy-driven caching.
 */
export interface CacheGateway {
	/**
	 * Get a cached value using the policy.
	 * Returns null if not found, expired, or value fails type validation.
	 */
	get<TParams, TValue>(
		policy: CachePolicy<TParams, TValue>,
		params: TParams,
	): Promise<TValue | null>;

	/**
	 * Set a value in cache using the policy's TTL and key generation.
	 */
	set<TParams, TValue>(
		policy: CachePolicy<TParams, TValue>,
		params: TParams,
		value: TValue,
	): Promise<void>;

	/**
	 * Delete a cached value.
	 */
	delete<TParams, TValue>(
		policy: CachePolicy<TParams, TValue>,
		params: TParams,
	): Promise<void>;
}
