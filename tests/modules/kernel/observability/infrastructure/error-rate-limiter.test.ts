import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { createErrorRateLimiter } from "@/modules/kernel/observability/infrastructure/error-rate-limiter";

describe("createErrorRateLimiter", () => {
	let mockClock: Clock;
	let currentTime: number;

	beforeEach(() => {
		vi.useFakeTimers();
		currentTime = Date.now();
		mockClock = {
			now: () => new Date(currentTime),
		};
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	describe("check", () => {
		it("allows requests under limit", () => {
			const limiter = createErrorRateLimiter(
				{ maxPerWindow: 3, windowMs: 1000 },
				mockClock,
			);

			const r1 = limiter.check("key");
			expect(r1.allowed).toBe(true);
			expect(r1.suppressedCount).toBe(0);

			const r2 = limiter.check("key");
			expect(r2.allowed).toBe(true);
			expect(r2.suppressedCount).toBe(0);

			const r3 = limiter.check("key");
			expect(r3.allowed).toBe(true);
			expect(r3.suppressedCount).toBe(0);
		});

		it("blocks requests over limit", () => {
			const limiter = createErrorRateLimiter(
				{ maxPerWindow: 3, windowMs: 1000 },
				mockClock,
			);

			limiter.check("key");
			limiter.check("key");
			limiter.check("key");

			const result = limiter.check("key");
			expect(result.allowed).toBe(false);
			expect(result.suppressedCount).toBe(1);
		});

		it("tracks suppressed count correctly", () => {
			const limiter = createErrorRateLimiter(
				{ maxPerWindow: 2, windowMs: 1000 },
				mockClock,
			);

			limiter.check("key");
			limiter.check("key");

			expect(limiter.check("key").suppressedCount).toBe(1);
			expect(limiter.check("key").suppressedCount).toBe(2);
			expect(limiter.check("key").suppressedCount).toBe(3);
		});

		it("resets after window expires", () => {
			const limiter = createErrorRateLimiter(
				{ maxPerWindow: 2, windowMs: 1000 },
				mockClock,
			);

			limiter.check("key");
			limiter.check("key");

			const blocked = limiter.check("key");
			expect(blocked.allowed).toBe(false);

			currentTime += 1001;

			const allowed = limiter.check("key");
			expect(allowed.allowed).toBe(true);
			// Reports the 1 suppressed error from previous window
			expect(allowed.suppressedCount).toBe(1);
		});

		it("returns suppressed count on next allowed call after being blocked", () => {
			const limiter = createErrorRateLimiter(
				{ maxPerWindow: 3, windowMs: 1000 },
				mockClock,
			);

			// Use up the limit
			limiter.check("key");
			limiter.check("key");
			limiter.check("key");

			// These get suppressed
			limiter.check("key"); // suppressed 1
			limiter.check("key"); // suppressed 2
			limiter.check("key"); // suppressed 3

			// Window expires
			currentTime += 1001;

			// Next allowed call should report the 3 suppressed errors
			const allowed = limiter.check("key");
			expect(allowed.allowed).toBe(true);
			expect(allowed.suppressedCount).toBe(3);

			// Subsequent allowed call should have 0 suppressed (was reset)
			const allowed2 = limiter.check("key");
			expect(allowed2.allowed).toBe(true);
			expect(allowed2.suppressedCount).toBe(0);
		});

		it("prunes stale buckets on check", () => {
			const limiter = createErrorRateLimiter(
				{ maxPerWindow: 1, windowMs: 100 },
				mockClock,
			);

			// Create multiple buckets
			limiter.check("key1");
			limiter.check("key2");
			limiter.check("key3");

			// Advance time to make all buckets stale
			currentTime += 101;

			// Check a new key - should trigger pruning
			limiter.check("key4");

			// Original keys should be allowed again (their buckets were pruned)
			expect(limiter.check("key1").allowed).toBe(true);
			expect(limiter.check("key2").allowed).toBe(true);
			expect(limiter.check("key3").allowed).toBe(true);
		});

		it("tracks separate keys independently", () => {
			const limiter = createErrorRateLimiter(
				{ maxPerWindow: 2, windowMs: 1000 },
				mockClock,
			);

			limiter.check("key1");
			limiter.check("key1");
			expect(limiter.check("key1").allowed).toBe(false);

			const key2Result = limiter.check("key2");
			expect(key2Result.allowed).toBe(true);
			expect(key2Result.suppressedCount).toBe(0);
		});
	});

	describe("reset", () => {
		it("clears all buckets", () => {
			const limiter = createErrorRateLimiter(
				{ maxPerWindow: 1, windowMs: 1000 },
				mockClock,
			);

			limiter.check("key1");
			limiter.check("key2");

			expect(limiter.check("key1").allowed).toBe(false);
			expect(limiter.check("key2").allowed).toBe(false);

			limiter.reset();

			expect(limiter.check("key1").allowed).toBe(true);
			expect(limiter.check("key2").allowed).toBe(true);
		});
	});

	describe("edge cases", () => {
		it("handles single request limit", () => {
			const limiter = createErrorRateLimiter(
				{ maxPerWindow: 1, windowMs: 1000 },
				mockClock,
			);

			expect(limiter.check("key").allowed).toBe(true);
			expect(limiter.check("key").allowed).toBe(false);
		});

		it("handles empty string key", () => {
			const limiter = createErrorRateLimiter(
				{ maxPerWindow: 2, windowMs: 1000 },
				mockClock,
			);

			const result = limiter.check("");
			expect(result.allowed).toBe(true);
		});

		it("handles very short window", () => {
			const limiter = createErrorRateLimiter(
				{ maxPerWindow: 1, windowMs: 10 },
				mockClock,
			);

			expect(limiter.check("key").allowed).toBe(true);
			expect(limiter.check("key").allowed).toBe(false);

			currentTime += 11;

			expect(limiter.check("key").allowed).toBe(true);
		});
	});
});
