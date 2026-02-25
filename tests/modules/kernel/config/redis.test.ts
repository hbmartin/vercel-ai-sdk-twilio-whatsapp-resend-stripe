import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("modules/kernel/config/redis", () => {
	beforeEach(() => {
		vi.resetModules();
	});

	afterEach(() => {
		vi.unstubAllEnvs();
		delete process.env["NODE_ENV"];
		delete process.env["KV_REST_API_URL"];
		delete process.env["KV_REST_API_TOKEN"];
	});

	it("allows non-https KV_REST_API_URL outside production", async () => {
		process.env["NODE_ENV"] = "test";
		process.env["KV_REST_API_URL"] = "http://localhost:8079";
		process.env["KV_REST_API_TOKEN"] = "token";

		const { getRedisConfig } = await import("@/modules/kernel/config/redis");
		const config = getRedisConfig();

		expect(config.isConfigured).toBe(true);
		expect(config.restUrl).toBe("http://localhost:8079");
	});

	it("requires https KV_REST_API_URL in production", async () => {
		process.env["NODE_ENV"] = "production";
		process.env["KV_REST_API_URL"] = "http://redis.example.com";
		process.env["KV_REST_API_TOKEN"] = "token";

		await expect(import("@/modules/kernel/config/redis")).rejects.toThrow(
			"KV_REST_API_URL must use https:// in production.",
		);
	});

	it("accepts https KV_REST_API_URL in production", async () => {
		process.env["NODE_ENV"] = "production";
		process.env["KV_REST_API_URL"] = "https://redis.example.com";
		process.env["KV_REST_API_TOKEN"] = "token";

		const { getRedisConfig } = await import("@/modules/kernel/config/redis");
		const config = getRedisConfig();

		expect(config.isConfigured).toBe(true);
		expect(config.restUrl).toBe("https://redis.example.com");
	});
});
