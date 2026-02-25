import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("modules/kernel/config/environment", () => {
	beforeEach(() => {
		vi.resetModules();
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("exports vercelEnv from environment", async () => {
		process.env["VERCEL_ENV"] = "production";

		const { vercelEnv } = await import("@/modules/kernel/config/environment");

		expect(vercelEnv).toBe("production");
	});
});
