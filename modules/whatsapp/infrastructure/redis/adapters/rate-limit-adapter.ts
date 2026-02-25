/** biome-ignore-all lint/suspicious/useAwait: tracing callbacks return Promises */
import "server-only";

import { type Span, SpanStatusCode, trace } from "@opentelemetry/api";
import { type Duration, Ratelimit } from "@upstash/ratelimit";
import type { Redis } from "@upstash/redis";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { createDefaultClock } from "@/modules/kernel/infrastructure/default-ports";
import type { RateLimitPort, RateLimitResult } from "../ports";

const tracer = trace.getTracer("redis-ratelimit");

/**
 * Calculate how long to wait before retrying rate limit check.
 * Clamps between 10ms (avoid tight loops) and 1000ms (safety cap).
 */
function calculateWaitTime(
	resetTimestamp: number,
	remainingTimeMs: number,
	nowMs: number,
): number {
	const msUntilReset = resetTimestamp - nowMs;
	return Math.min(Math.max(msUntilReset, 10), 1000, remainingTimeMs);
}

/**
 * Convert Upstash rate limit response to our port's result type.
 */
function toRateLimitResult(result: {
	success: boolean;
	remaining: number;
	reset: number;
	pending?: Promise<unknown> | undefined;
}): RateLimitResult {
	const rateLimitResult: RateLimitResult = {
		success: result.success,
		remaining: result.remaining,
		reset: result.reset,
	};
	if (result.pending !== undefined) {
		rateLimitResult.pending = result.pending;
	}
	return rateLimitResult;
}

export interface UpstashRateLimitOptions {
	/** Requests allowed per window */
	requests: number;
	/** Window duration (e.g., "1 s", "10 s", "1 m", "1 h") */
	window: Duration;
	/** Optional prefix for rate limit keys */
	prefix?: string;
	/** Enable analytics (requires waitUntil for serverless). Default: false */
	analytics?: boolean;
}

/**
 * Rate limiter using @upstash/ratelimit with sliding window algorithm.
 * Returns a pending promise for use with waitUntil for analytics.
 */
export class UpstashRateLimitAdapter implements RateLimitPort {
	private readonly ratelimit: Ratelimit;
	private readonly clock: Clock;

	constructor(
		redis: Redis,
		options: UpstashRateLimitOptions,
		clock: Clock = createDefaultClock(),
	) {
		this.ratelimit = new Ratelimit({
			redis,
			limiter: Ratelimit.slidingWindow(options.requests, options.window),
			prefix: options.prefix ?? "@upstash/ratelimit",
			analytics: options.analytics ?? false,
		});
		this.clock = clock;
	}

	/**
	 * Wraps an operation with OpenTelemetry tracing and consistent error handling.
	 * Fails open on errors (returns success=true with remaining=-1).
	 */
	private async withTracing<T>(
		spanName: string,
		attributes: Record<string, string | number>,
		handler: (span: Span) => Promise<T>,
		onError: () => T,
	): Promise<T> {
		return tracer.startActiveSpan(spanName, async (span) => {
			for (const [key, value] of Object.entries(attributes)) {
				span.setAttribute(key, value);
			}

			try {
				return await handler(span);
			} catch (error) {
				span.recordException(error as Error);
				span.setStatus({ code: SpanStatusCode.ERROR });
				return onError();
			} finally {
				span.end();
			}
		});
	}

	async limit(key: string, count = 1): Promise<RateLimitResult> {
		return this.withTracing<RateLimitResult>(
			"ratelimit.check",
			{ "ratelimit.key": key, "ratelimit.count": count },
			async (span) => {
				const result = await this.ratelimit.limit(key, { rate: count });

				span.setAttribute("ratelimit.success", result.success);
				span.setAttribute("ratelimit.remaining", result.remaining);
				span.setAttribute("ratelimit.limit", result.limit);
				span.setStatus({ code: SpanStatusCode.OK });

				return toRateLimitResult(result);
			},
			() => ({
				success: true,
				remaining: -1,
				reset: 0,
			}),
		);
	}

	async blockUntil(
		key: string,
		timeoutMs: number,
		count = 1,
	): Promise<RateLimitResult> {
		return this.withTracing<RateLimitResult>(
			"ratelimit.blockUntil",
			{
				"ratelimit.key": key,
				"ratelimit.count": count,
				"ratelimit.timeout_ms": timeoutMs,
			},
			async (span) => {
				const startTime = this.clock.now().getTime();
				// Updated each iteration; success path returns successful result,
				// timeout path returns most recent failed result
				let lastResult: RateLimitResult;
				let attempts = 0;

				while (true) {
					attempts++;
					// biome-ignore lint/performance/noAwaitInLoops: retry loop for rate limiting
					const result = await this.ratelimit.limit(key, { rate: count });
					lastResult = toRateLimitResult(result);

					if (result.success) {
						span.setAttribute("ratelimit.success", true);
						span.setAttribute("ratelimit.attempts", attempts);
						span.setAttribute("ratelimit.remaining", result.remaining);
						span.setStatus({ code: SpanStatusCode.OK });
						return lastResult;
					}

					const nowMs = this.clock.now().getTime();
					const elapsed = nowMs - startTime;
					if (elapsed >= timeoutMs) {
						span.setAttribute("ratelimit.success", false);
						span.setAttribute("ratelimit.attempts", attempts);
						span.setAttribute("ratelimit.timeout_reached", true);
						span.setStatus({ code: SpanStatusCode.OK });
						return lastResult;
					}

					const waitTime = calculateWaitTime(
						result.reset,
						timeoutMs - elapsed,
						nowMs,
					);
					span.setAttribute("ratelimit.wait_ms", waitTime);

					await new Promise((resolve) => setTimeout(resolve, waitTime));
				}
			},
			() => ({
				success: true,
				remaining: -1,
				reset: 0,
			}),
		);
	}
}
