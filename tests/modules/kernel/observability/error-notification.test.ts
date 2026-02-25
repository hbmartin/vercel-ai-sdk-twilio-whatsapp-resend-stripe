import { describe, expect, it, vi } from "vitest";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { ErrorNotifier } from "@/modules/kernel/observability";
import { createErrorNotifier } from "@/modules/kernel/observability/error-notification";

const testClock: Clock = { now: () => new Date("2025-01-01T00:00:00Z") };

describe("createErrorNotifier", () => {
	it("returns noop notifier when pushover token is missing", () => {
		const createNoopNotifier = vi.fn<() => ErrorNotifier>(() => ({
			notify: vi.fn(),
		}));
		const createPushoverNotifier = vi.fn();

		createErrorNotifier({
			clock: testClock,
			config: {
				pushoverToken: undefined,
				pushoverUserKey: "usr",
				rateLimitMax: 5,
				rateLimitWindowMs: 60_000,
			},
			createNoopNotifier,
			createPushoverNotifier,
		});

		expect(createNoopNotifier).toHaveBeenCalledTimes(1);
		expect(createPushoverNotifier).not.toHaveBeenCalled();
	});

	it("returns noop notifier when pushover user key is missing", () => {
		const createNoopNotifier = vi.fn<() => ErrorNotifier>(() => ({
			notify: vi.fn(),
		}));
		const createPushoverNotifier = vi.fn();

		createErrorNotifier({
			clock: testClock,
			config: {
				pushoverToken: "tok",
				pushoverUserKey: undefined,
				rateLimitMax: 5,
				rateLimitWindowMs: 60_000,
			},
			createNoopNotifier,
			createPushoverNotifier,
		});

		expect(createNoopNotifier).toHaveBeenCalledTimes(1);
		expect(createPushoverNotifier).not.toHaveBeenCalled();
	});

	it("creates rate limiter with config values and clock", () => {
		const rateLimiter = {
			check: vi.fn().mockReturnValue({ allowed: true, suppressedCount: 0 }),
			reset: vi.fn(),
		};
		const createRateLimiter = vi.fn(() => rateLimiter);
		const createPushoverNotifier = vi.fn<() => ErrorNotifier>(() => ({
			notify: vi.fn(),
		}));

		createErrorNotifier({
			clock: testClock,
			config: {
				pushoverToken: "tok",
				pushoverUserKey: "usr",
				rateLimitMax: 10,
				rateLimitWindowMs: 120_000,
			},
			createRateLimiter,
			createPushoverNotifier,
		});

		expect(createRateLimiter).toHaveBeenCalledWith(
			{ maxPerWindow: 10, windowMs: 120_000 },
			testClock,
		);
		expect(createPushoverNotifier).toHaveBeenCalledWith(
			expect.objectContaining({ rateLimiter }),
		);
	});

	it("passes pushover credentials to notifier factory", () => {
		const createPushoverNotifier = vi.fn<() => ErrorNotifier>(() => ({
			notify: vi.fn(),
		}));

		createErrorNotifier({
			clock: testClock,
			config: {
				pushoverToken: "my-token",
				pushoverUserKey: "my-user",
				rateLimitMax: 5,
				rateLimitWindowMs: 60_000,
			},
			createPushoverNotifier,
		});

		expect(createPushoverNotifier).toHaveBeenCalledWith(
			expect.objectContaining({
				pushoverToken: "my-token",
				pushoverUserKey: "my-user",
			}),
		);
	});

	it("delegates notify to the created notifier", () => {
		const notify = vi.fn();
		const createPushoverNotifier = vi.fn<() => ErrorNotifier>(() => ({
			notify,
		}));

		const notifier = createErrorNotifier({
			clock: testClock,
			config: {
				pushoverToken: "tok",
				pushoverUserKey: "usr",
				rateLimitMax: 5,
				rateLimitWindowMs: 60_000,
			},
			createPushoverNotifier,
		});

		const context = { service: "test", fields: { event: "test.error" } };
		notifier.notify(context);

		expect(notify).toHaveBeenCalledWith(context);
	});
});
