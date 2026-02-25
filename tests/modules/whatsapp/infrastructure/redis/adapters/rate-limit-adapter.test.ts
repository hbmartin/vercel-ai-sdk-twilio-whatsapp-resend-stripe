import type { Redis } from "@upstash/redis";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import {
	UpstashRateLimitAdapter,
	type UpstashRateLimitOptions,
} from "@/modules/whatsapp/infrastructure/redis/adapters/rate-limit-adapter";

// Hoist mocks to ensure they're available at module load time
const mocks = vi.hoisted(() => {
	const mockLimit = vi.fn();
	const mockSlidingWindow = vi.fn().mockReturnValue("sliding-window-limiter");
	const constructorArgs: unknown[][] = [];

	// Mock class that can be instantiated with `new`
	class MockRatelimitClass {
		limit = mockLimit;

		constructor(...args: unknown[]) {
			constructorArgs.push(args);
		}

		static slidingWindow = mockSlidingWindow;
	}

	return {
		mockLimit,
		mockSlidingWindow,
		MockRatelimitClass,
		constructorArgs,
		clearConstructorArgs: () => {
			constructorArgs.length = 0;
		},
	};
});

// Mock the OpenTelemetry tracer
vi.mock("@opentelemetry/api", () => ({
	SpanStatusCode: { OK: 0, ERROR: 1 },
	trace: {
		getTracer: () => ({
			startActiveSpan: (_name: string, fn: (span: MockSpan) => unknown) => {
				const mockSpan: MockSpan = {
					setAttribute: vi.fn(),
					setStatus: vi.fn(),
					recordException: vi.fn(),
					end: vi.fn(),
				};
				return fn(mockSpan);
			},
		}),
	},
}));

// Mock @upstash/ratelimit
vi.mock("@upstash/ratelimit", () => ({
	Ratelimit: mocks.MockRatelimitClass,
}));

interface MockSpan {
	setAttribute: ReturnType<typeof vi.fn>;
	setStatus: ReturnType<typeof vi.fn>;
	recordException: ReturnType<typeof vi.fn>;
	end: ReturnType<typeof vi.fn>;
}

/**
 * Creates a minimal mock Redis instance.
 * An empty object suffices because the Ratelimit library is mocked -
 * the Redis instance is passed to Ratelimit's constructor but never
 * directly accessed in these tests.
 */
function createMockRedis(): Redis {
	return {} as Partial<Redis> as Redis;
}

/**
 * Creates a mock clock that uses vitest's fake timers.
 */
function createMockClock(): Clock {
	return {
		now: () => new Date(),
	};
}

describe("UpstashRateLimitAdapter", () => {
	let mockRedis: Redis;
	let mockClock: Clock;
	let adapter: UpstashRateLimitAdapter;
	const defaultOptions: UpstashRateLimitOptions = {
		requests: 10,
		window: "1 s",
	};

	beforeEach(() => {
		vi.useFakeTimers();
		mockRedis = createMockRedis();
		mockClock = createMockClock();
		mocks.mockLimit.mockReset();
		mocks.clearConstructorArgs();
		adapter = new UpstashRateLimitAdapter(mockRedis, defaultOptions, mockClock);
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	describe("limit", () => {
		it("returns success when under limit", async () => {
			mocks.mockLimit.mockResolvedValue({
				success: true,
				remaining: 9,
				reset: Date.now() + 1000,
				limit: 10,
			});

			const result = await adapter.limit("test-key");

			expect(result.success).toBe(true);
			expect(result.remaining).toBe(9);
			expect(mocks.mockLimit).toHaveBeenCalledWith("test-key", { rate: 1 });
		});

		it("returns failure when over limit", async () => {
			mocks.mockLimit.mockResolvedValue({
				success: false,
				remaining: 0,
				reset: Date.now() + 1000,
				limit: 10,
			});

			const result = await adapter.limit("test-key");

			expect(result.success).toBe(false);
			expect(result.remaining).toBe(0);
		});

		it("passes count parameter to limit", async () => {
			mocks.mockLimit.mockResolvedValue({
				success: true,
				remaining: 5,
				reset: Date.now() + 1000,
				limit: 10,
			});

			await adapter.limit("test-key", 5);

			expect(mocks.mockLimit).toHaveBeenCalledWith("test-key", { rate: 5 });
		});

		it("includes pending promise when present", async () => {
			const pendingPromise = Promise.resolve();
			mocks.mockLimit.mockResolvedValue({
				success: true,
				remaining: 9,
				reset: Date.now() + 1000,
				limit: 10,
				pending: pendingPromise,
			});

			const result = await adapter.limit("test-key");

			expect(result.pending).toBe(pendingPromise);
		});

		it("fails open on Redis error", async () => {
			mocks.mockLimit.mockRejectedValue(new Error("Redis error"));

			const result = await adapter.limit("test-key");

			expect(result.success).toBe(true);
			expect(result.remaining).toBe(-1);
			expect(result.reset).toBe(0);
		});
	});

	describe("blockUntil", () => {
		it("returns immediately when tokens available", async () => {
			mocks.mockLimit.mockResolvedValue({
				success: true,
				remaining: 9,
				reset: Date.now() + 1000,
				limit: 10,
			});

			const result = await adapter.blockUntil("test-key", 5000);

			expect(result.success).toBe(true);
			expect(mocks.mockLimit).toHaveBeenCalledTimes(1);
		});

		it("waits and retries until success", async () => {
			const resetTime = Date.now() + 100;
			mocks.mockLimit
				.mockResolvedValueOnce({
					success: false,
					remaining: 0,
					reset: resetTime,
					limit: 10,
				})
				.mockResolvedValueOnce({
					success: true,
					remaining: 9,
					reset: resetTime + 1000,
					limit: 10,
				});

			const resultPromise = adapter.blockUntil("test-key", 5000);

			// Advance timers to trigger retry
			await vi.advanceTimersByTimeAsync(100);

			const result = await resultPromise;

			expect(result.success).toBe(true);
			expect(mocks.mockLimit).toHaveBeenCalledTimes(2);
		});

		it("returns failure when timeout reached", async () => {
			mocks.mockLimit.mockResolvedValue({
				success: false,
				remaining: 0,
				reset: Date.now() + 10_000, // Reset far in future
				limit: 10,
			});

			const resultPromise = adapter.blockUntil("test-key", 100);

			// Advance past timeout
			await vi.advanceTimersByTimeAsync(200);

			const result = await resultPromise;

			expect(result.success).toBe(false);
		});

		it("passes count parameter to limit", async () => {
			mocks.mockLimit.mockResolvedValue({
				success: true,
				remaining: 5,
				reset: Date.now() + 1000,
				limit: 10,
			});

			await adapter.blockUntil("test-key", 5000, 5);

			expect(mocks.mockLimit).toHaveBeenCalledWith("test-key", { rate: 5 });
		});

		it("fails open on Redis error", async () => {
			mocks.mockLimit.mockRejectedValue(new Error("Redis error"));

			const result = await adapter.blockUntil("test-key", 5000);

			expect(result.success).toBe(true);
			expect(result.remaining).toBe(-1);
			expect(result.reset).toBe(0);
		});

		it("respects minimum wait time (10ms)", async () => {
			// Reset is in the past (0ms until reset)
			mocks.mockLimit
				.mockResolvedValueOnce({
					success: false,
					remaining: 0,
					reset: Date.now(), // Reset now
					limit: 10,
				})
				.mockResolvedValueOnce({
					success: true,
					remaining: 9,
					reset: Date.now() + 1000,
					limit: 10,
				});

			const resultPromise = adapter.blockUntil("test-key", 5000);

			// Should wait at least 10ms even if reset is immediate
			await vi.advanceTimersByTimeAsync(10);

			const result = await resultPromise;

			expect(result.success).toBe(true);
		});

		it("caps wait time at 1000ms", async () => {
			// Reset is far in the future
			mocks.mockLimit
				.mockResolvedValueOnce({
					success: false,
					remaining: 0,
					reset: Date.now() + 10_000, // 10 seconds
					limit: 10,
				})
				.mockResolvedValueOnce({
					success: true,
					remaining: 9,
					reset: Date.now() + 11_000,
					limit: 10,
				});

			const resultPromise = adapter.blockUntil("test-key", 5000);

			// Should wait max 1000ms, not 10000ms
			await vi.advanceTimersByTimeAsync(1000);

			const result = await resultPromise;

			expect(result.success).toBe(true);
			// Verify the adapter retried within the capped wait time
			expect(mocks.mockLimit).toHaveBeenCalledTimes(2);
		});

		it("caps wait time to remaining timeout", async () => {
			mocks.mockLimit
				.mockResolvedValueOnce({
					success: false,
					remaining: 0,
					reset: Date.now() + 5000, // Would normally wait 1000ms (capped)
					limit: 10,
				})
				.mockResolvedValueOnce({
					success: false,
					remaining: 0,
					reset: Date.now() + 5000,
					limit: 10,
				});

			// Only 50ms timeout remaining
			const resultPromise = adapter.blockUntil("test-key", 50);

			await vi.advanceTimersByTimeAsync(100);

			const result = await resultPromise;

			// Should have given up after timeout
			expect(result.success).toBe(false);
		});
	});
});
