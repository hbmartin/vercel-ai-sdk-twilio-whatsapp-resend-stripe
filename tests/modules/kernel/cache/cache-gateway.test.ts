import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/kernel/observability", () => ({
	createLogger: () => ({
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
	}),
	getRequestContext: () => ({ requestId: "test-request-id" }),
}));

vi.mock("@/modules/kernel/infrastructure/redis", () => ({
	getRedisClient: vi.fn(() => null),
}));

describe("createCacheGateway", () => {
	beforeEach(() => {
		vi.resetModules();
		vi.clearAllMocks();
		vi.stubEnv("NODE_ENV", "test");
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("throws when redis is unavailable outside tests", async () => {
		vi.stubEnv("NODE_ENV", "production");
		vi.stubEnv("PLAYWRIGHT_TEST_BASE_URL", "");
		vi.stubEnv("PLAYWRIGHT", "");
		vi.stubEnv("CI_PLAYWRIGHT", "");

		const { createCacheGateway } = await import(
			"@/modules/kernel/infrastructure/cache"
		);

		expect(() => createCacheGateway()).toThrow(
			"Redis cache is required. Configure KV_REST_API_URL and KV_REST_API_TOKEN, or inject a CacheGateway in tests.",
		);
	});
});
