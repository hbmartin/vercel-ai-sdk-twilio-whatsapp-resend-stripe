/** biome-ignore-all lint/suspicious/useAwait: async interface implementation */
import type {
	RateLimitPort,
	RateLimitResult,
} from "@/modules/whatsapp/infrastructure/redis/ports";

interface BucketState {
	count: number;
	windowStart: number;
}

/**
 * In-memory rate limiter for unit tests.
 * Implements simple fixed window algorithm.
 */
export class InMemoryRateLimit implements RateLimitPort {
	private readonly buckets = new Map<string, BucketState>();
	private readonly maxRequests: number;
	private readonly windowMs: number;

	constructor(options: { maxRequests: number; windowMs: number }) {
		this.maxRequests = options.maxRequests;
		this.windowMs = options.windowMs;
	}

	async limit(key: string, count = 1): Promise<RateLimitResult> {
		const now = Date.now();
		let bucket = this.buckets.get(key);

		// Reset window if expired
		if (!bucket || now - bucket.windowStart >= this.windowMs) {
			bucket = { count: 0, windowStart: now };
			this.buckets.set(key, bucket);
		}

		const reset = bucket.windowStart + this.windowMs;

		// Check if we have enough capacity for the requested count
		if (bucket.count + count > this.maxRequests) {
			return {
				success: false,
				remaining: Math.max(0, this.maxRequests - bucket.count),
				reset,
			};
		}

		bucket.count += count;
		const remaining = Math.max(0, this.maxRequests - bucket.count);

		return {
			success: true,
			remaining,
			reset,
		};
	}

	async blockUntil(
		key: string,
		timeoutMs: number,
		count = 1,
	): Promise<RateLimitResult> {
		const startTime = Date.now();

		while (true) {
			const result = await this.limit(key, count);

			if (result.success) {
				return result;
			}

			const elapsed = Date.now() - startTime;
			if (elapsed >= timeoutMs) {
				return result;
			}

			// Wait until tokens become available based on reset timestamp
			const msUntilReset = result.reset - Date.now();
			const remainingTime = timeoutMs - elapsed;
			// Clamp: min 10ms (avoid tight loops), max 1000ms (safety cap)
			const waitTime = Math.min(
				Math.max(msUntilReset, 10),
				1000,
				remainingTime,
			);

			await new Promise((resolve) => setTimeout(resolve, waitTime));
		}
	}

	/** Test helper: reset all buckets */
	reset(): void {
		this.buckets.clear();
	}

	/** Test helper: get bucket count */
	getBucketCount(): number {
		return this.buckets.size;
	}

	/** Test helper: get current count for a key */
	getCount(key: string): number {
		return this.buckets.get(key)?.count ?? 0;
	}
}
