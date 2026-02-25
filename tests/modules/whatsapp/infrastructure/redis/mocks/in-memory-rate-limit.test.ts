import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InMemoryRateLimit } from "@/tests/mocks/whatsapp/in-memory-rate-limit";

describe("InMemoryRateLimit", () => {
	let limiter: InMemoryRateLimit;

	beforeEach(() => {
		vi.useFakeTimers();
		limiter = new InMemoryRateLimit({ maxRequests: 3, windowMs: 1000 });
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	describe("limit", () => {
		it("allows requests under limit", async () => {
			const r1 = await limiter.limit("key");
			expect(r1.success).toBe(true);
			expect(r1.remaining).toBe(2);

			const r2 = await limiter.limit("key");
			expect(r2.success).toBe(true);
			expect(r2.remaining).toBe(1);

			const r3 = await limiter.limit("key");
			expect(r3.success).toBe(true);
			expect(r3.remaining).toBe(0);
		});

		it("blocks requests over limit", async () => {
			await limiter.limit("key");
			await limiter.limit("key");
			await limiter.limit("key");

			const result = await limiter.limit("key");
			expect(result.success).toBe(false);
			expect(result.remaining).toBe(0);
		});

		it("returns reset timestamp", async () => {
			const now = Date.now();
			const result = await limiter.limit("key");

			expect(result.reset).toBe(now + 1000);
		});

		it("resets after window expires", async () => {
			await limiter.limit("key");
			await limiter.limit("key");
			await limiter.limit("key");

			const blocked = await limiter.limit("key");
			expect(blocked.success).toBe(false);

			vi.advanceTimersByTime(1001);

			const allowed = await limiter.limit("key");
			expect(allowed.success).toBe(true);
			expect(allowed.remaining).toBe(2);
		});

		it("tracks separate keys independently", async () => {
			// Exhaust key1
			await limiter.limit("key1");
			await limiter.limit("key1");
			await limiter.limit("key1");
			expect((await limiter.limit("key1")).success).toBe(false);

			// key2 should still work
			const key2Result = await limiter.limit("key2");
			expect(key2Result.success).toBe(true);
			expect(key2Result.remaining).toBe(2);
		});

		it("does not return pending promise (not needed for in-memory)", async () => {
			const result = await limiter.limit("key");
			expect(result.pending).toBeUndefined();
		});
	});

	describe("test helpers", () => {
		it("reset() clears all buckets", async () => {
			await limiter.limit("key1");
			await limiter.limit("key2");
			expect(limiter.getBucketCount()).toBe(2);

			limiter.reset();
			expect(limiter.getBucketCount()).toBe(0);
		});

		it("getBucketCount() returns number of tracked keys", async () => {
			expect(limiter.getBucketCount()).toBe(0);

			await limiter.limit("key1");
			expect(limiter.getBucketCount()).toBe(1);

			await limiter.limit("key2");
			expect(limiter.getBucketCount()).toBe(2);

			await limiter.limit("key1"); // Same key, no new bucket
			expect(limiter.getBucketCount()).toBe(2);
		});

		it("getCount() returns current count for key", async () => {
			expect(limiter.getCount("key")).toBe(0);

			await limiter.limit("key");
			expect(limiter.getCount("key")).toBe(1);

			await limiter.limit("key");
			expect(limiter.getCount("key")).toBe(2);
		});
	});

	describe("blockUntil", () => {
		it("returns immediately when tokens available", async () => {
			const result = await limiter.blockUntil("key", 1000);
			expect(result.success).toBe(true);
			expect(result.remaining).toBe(2);
		});

		it("waits and succeeds when window resets within timeout", async () => {
			// Exhaust all tokens
			await limiter.limit("key");
			await limiter.limit("key");
			await limiter.limit("key");

			// Start blocking call - don't await yet
			const blockPromise = limiter.blockUntil("key", 2000);

			// Run all timers to completion (handles exponential backoff loop)
			await vi.runAllTimersAsync();

			const result = await blockPromise;
			expect(result.success).toBe(true);
		});

		it("returns failure when timeout reached", async () => {
			// Exhaust all tokens
			await limiter.limit("key");
			await limiter.limit("key");
			await limiter.limit("key");

			// Start blocking call with short timeout - don't await yet
			const blockPromise = limiter.blockUntil("key", 100);

			// Advance time past timeout using async version
			await vi.advanceTimersByTimeAsync(150);

			const result = await blockPromise;
			expect(result.success).toBe(false);
		});

		it("works with multi-token requests atomically", async () => {
			// Use 2 tokens, leaving 1
			await limiter.limit("key", 2);

			// Try to get 2 more tokens - start promise without await
			const blockPromise = limiter.blockUntil("key", 50, 2);

			// Advance past timeout
			await vi.advanceTimersByTimeAsync(100);

			const result = await blockPromise;
			// Should fail because window hasn't reset and we need 2 tokens
			expect(result.success).toBe(false);
		});

		it("succeeds after window reset for multi-token requests", async () => {
			// Use all 3 tokens
			await limiter.limit("key", 3);

			// Try to get 2 more tokens - don't await yet
			const blockPromise = limiter.blockUntil("key", 2000, 2);

			// Run all timers to completion (handles exponential backoff loop)
			await vi.runAllTimersAsync();

			const result = await blockPromise;
			expect(result.success).toBe(true);
			expect(result.remaining).toBe(1);
		});

		it("tracks separate keys independently", async () => {
			// Exhaust key1
			await limiter.limit("key1", 3);

			// key1 should block - don't await yet
			const key1Promise = limiter.blockUntil("key1", 100);

			// key2 should succeed immediately
			const key2Result = await limiter.blockUntil("key2", 100);
			expect(key2Result.success).toBe(true);

			// Advance time for key1 timeout
			await vi.advanceTimersByTimeAsync(150);

			const key1Result = await key1Promise;
			expect(key1Result.success).toBe(false);
		});

		it("waits based on reset timestamp, not exponential backoff", async () => {
			// Window is 1000ms, exhaust tokens
			await limiter.limit("key", 3);

			const startTime = Date.now();

			// Start blocking - should wait ~1000ms until reset, not 50ms backoff
			const blockPromise = limiter.blockUntil("key", 2000);

			// Advance exactly to window reset
			await vi.advanceTimersByTimeAsync(1000);

			const result = await blockPromise;
			expect(result.success).toBe(true);
			// Should have taken approximately 1000ms (the window duration)
			expect(Date.now() - startTime).toBe(1000);
		});

		it("respects minimum wait time (10ms) when reset is in past", async () => {
			// Create a limiter with very short window
			const shortLimiter = new InMemoryRateLimit({
				maxRequests: 1,
				windowMs: 5,
			});

			await shortLimiter.limit("key");

			// Window expires in 5ms, but min wait is 10ms
			const blockPromise = shortLimiter.blockUntil("key", 100);

			// After 10ms (minimum wait), window has reset
			await vi.advanceTimersByTimeAsync(10);

			const result = await blockPromise;
			expect(result.success).toBe(true);
		});

		it("respects maximum wait time (1000ms) cap", async () => {
			// Create a limiter with very long window
			const longLimiter = new InMemoryRateLimit({
				maxRequests: 1,
				windowMs: 5000,
			});

			await longLimiter.limit("key");

			// Start blocking with long timeout
			const blockPromise = longLimiter.blockUntil("key", 10_000);

			// Should poll every 1000ms (capped), not wait 5000ms at once
			// After 1000ms, should have made at least one retry
			await vi.advanceTimersByTimeAsync(1000);

			// Still waiting, window hasn't reset
			// Advance to window reset
			await vi.advanceTimersByTimeAsync(4000);

			const result = await blockPromise;
			expect(result.success).toBe(true);
		});
	});

	describe("edge cases", () => {
		it("handles single request limit", async () => {
			const singleLimit = new InMemoryRateLimit({
				maxRequests: 1,
				windowMs: 1000,
			});

			expect((await singleLimit.limit("key")).success).toBe(true);
			expect((await singleLimit.limit("key")).success).toBe(false);
		});

		it("handles high request limits", async () => {
			const highLimit = new InMemoryRateLimit({
				maxRequests: 1000,
				windowMs: 1000,
			});

			for (let i = 0; i < 1000; i++) {
				const result = await highLimit.limit("key");
				expect(result.success).toBe(true);
				expect(result.remaining).toBe(999 - i);
			}

			expect((await highLimit.limit("key")).success).toBe(false);
		});

		it("handles empty string key", async () => {
			const result = await limiter.limit("");
			expect(result.success).toBe(true);
			expect(limiter.getCount("")).toBe(1);
		});

		it("handles very short window", async () => {
			const shortWindow = new InMemoryRateLimit({
				maxRequests: 1,
				windowMs: 10,
			});

			expect((await shortWindow.limit("key")).success).toBe(true);
			expect((await shortWindow.limit("key")).success).toBe(false);

			vi.advanceTimersByTime(11);

			expect((await shortWindow.limit("key")).success).toBe(true);
		});
	});
});
