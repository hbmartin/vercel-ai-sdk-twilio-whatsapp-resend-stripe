import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Clock } from "@/modules/kernel/application/ports/clock";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => {
	const getDefaultClock = vi.fn<() => Clock>(() => ({
		now: () => new Date("2025-01-01T00:00:00.000Z"),
	}));
	const getErrorNotificationsConfig = vi.fn(() => ({
		enabled: false,
		pushoverToken: undefined,
		pushoverUserKey: undefined,
		rateLimitMax: 5,
		rateLimitWindowMs: 60_000,
	}));
	const createErrorNotifier = vi.fn(() => ({ notify: vi.fn() }));
	const createObservability = vi.fn((params: unknown) => ({
		...(params as object),
		log: vi.fn(),
		createLogger: vi.fn(() => ({
			debug: vi.fn(),
			info: vi.fn(),
			warn: vi.fn(),
			error: vi.fn(),
		})),
	}));

	return {
		getDefaultClock,
		getErrorNotificationsConfig,
		createErrorNotifier,
		createObservability,
	};
});

vi.mock("@/app/composition/clock", () => ({
	getDefaultClock: mocks.getDefaultClock,
}));

vi.mock("@/modules/kernel/config/environment", () => ({
	nodeEnv: "test",
	vercelEnv: "test",
}));

vi.mock("@/modules/kernel/observability/config/error-notifications", () => ({
	getErrorNotificationsConfig: mocks.getErrorNotificationsConfig,
}));

vi.mock("@/modules/kernel/observability/error-notification", () => ({
	createErrorNotifier: mocks.createErrorNotifier,
}));

vi.mock("@/modules/kernel/observability/factory", () => ({
	createObservability: mocks.createObservability,
}));

describe("app/composition/observability", () => {
	beforeEach(() => {
		vi.resetModules();
		vi.clearAllMocks();
	});

	it("wires defaults through error notifier factory", async () => {
		const { getObservability } = await import(
			"@/app/composition/observability"
		);

		getObservability();

		expect(mocks.getDefaultClock).toHaveBeenCalledTimes(1);
		expect(mocks.getErrorNotificationsConfig).toHaveBeenCalledTimes(1);
		expect(mocks.createErrorNotifier).toHaveBeenCalledWith({
			clock: expect.objectContaining({ now: expect.any(Function) }),
			config: expect.objectContaining({ enabled: false }),
		});
		expect(mocks.createObservability).toHaveBeenCalledWith(
			expect.objectContaining({
				errorNotifier: expect.objectContaining({
					notify: expect.any(Function),
				}),
				nodeEnv: "test",
				vercelEnv: "test",
			}),
		);
	});

	it("uses explicit override notifier instead of creating one", async () => {
		const { getObservability } = await import(
			"@/app/composition/observability"
		);
		const overrideNotifier = { notify: vi.fn() };

		getObservability({ errorNotifier: overrideNotifier });

		expect(mocks.createErrorNotifier).not.toHaveBeenCalled();
		expect(mocks.createObservability).toHaveBeenCalledWith(
			expect.objectContaining({ errorNotifier: overrideNotifier }),
		);
	});

	it("returns cached singleton when called without overrides", async () => {
		const { getObservability } = await import(
			"@/app/composition/observability"
		);

		const first = getObservability();
		const second = getObservability();

		expect(first).toBe(second);
		expect(mocks.createObservability).toHaveBeenCalledTimes(1);
	});

	it("bypasses cache when override is provided", async () => {
		const { getObservability } = await import(
			"@/app/composition/observability"
		);
		const testClock: Clock = {
			now: () => new Date("2026-01-01T00:00:00.000Z"),
		};

		const overridden = getObservability({ clock: testClock });
		const defaultInstance = getObservability();

		expect(overridden).not.toBe(defaultInstance);
		expect(mocks.createObservability).toHaveBeenCalledTimes(2);
	});
});
