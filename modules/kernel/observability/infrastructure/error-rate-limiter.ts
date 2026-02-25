import type { Clock } from "@/modules/kernel/application/ports/clock";

interface BucketState {
	count: number;
	windowStart: number;
	suppressedSinceLastSent: number;
}

export interface RateLimitResult {
	allowed: boolean;
	suppressedCount: number;
}

export interface ErrorRateLimiter {
	check(key: string): RateLimitResult;
	reset(): void;
}

export interface ErrorRateLimiterConfig {
	maxPerWindow: number;
	windowMs: number;
}

export function createErrorRateLimiter(
	config: ErrorRateLimiterConfig,
	clock: Clock,
): ErrorRateLimiter {
	const buckets = new Map<string, BucketState>();

	function isStale(bucket: BucketState, now: number): boolean {
		return now - bucket.windowStart >= config.windowMs;
	}

	function pruneStale(now: number): void {
		for (const [key, bucket] of buckets) {
			// Only delete if stale AND no pending suppressed count to report
			if (isStale(bucket, now) && bucket.suppressedSinceLastSent === 0) {
				buckets.delete(key);
			}
		}
	}

	return {
		check(key: string): RateLimitResult {
			const now = clock.now().getTime();

			// Lazy prune stale buckets to prevent unbounded growth
			pruneStale(now);

			let bucket = buckets.get(key);

			if (!bucket) {
				bucket = { count: 0, windowStart: now, suppressedSinceLastSent: 0 };
				buckets.set(key, bucket);
			} else if (isStale(bucket, now)) {
				// Reset window but preserve suppressedSinceLastSent for reporting
				bucket.count = 0;
				bucket.windowStart = now;
			}

			bucket.count++;

			if (bucket.count <= config.maxPerWindow) {
				// Allowed: return accumulated suppressed count and reset it
				const suppressedCount = bucket.suppressedSinceLastSent;
				bucket.suppressedSinceLastSent = 0;
				return { allowed: true, suppressedCount };
			}

			// Not allowed: track this as suppressed
			bucket.suppressedSinceLastSent++;
			return {
				allowed: false,
				suppressedCount: bucket.suppressedSinceLastSent,
			};
		},

		reset(): void {
			buckets.clear();
		},
	};
}
