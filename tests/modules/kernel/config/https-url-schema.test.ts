import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("modules/kernel/config/https-url-schema", () => {
	beforeEach(() => {
		vi.resetModules();
	});

	afterEach(() => {
		vi.unstubAllEnvs();
		delete process.env["NODE_ENV"];
	});

	it("accepts https URL in production", async () => {
		process.env["NODE_ENV"] = "production";

		const { createProductionHttpsUrlSchema } = await import(
			"@/modules/kernel/config/https-url-schema"
		);

		const schema = createProductionHttpsUrlSchema({
			envVarName: "TEST_URL",
		});
		const result = schema.safeParse("https://example.com");

		expect(result.success).toBe(true);
	});

	it("rejects http URL in production", async () => {
		process.env["NODE_ENV"] = "production";

		const { createProductionHttpsUrlSchema } = await import(
			"@/modules/kernel/config/https-url-schema"
		);

		const schema = createProductionHttpsUrlSchema({
			envVarName: "TEST_URL",
		});
		const result = schema.safeParse("http://example.com");

		expect(result.success).toBe(false);
	});

	it("accepts http URL in non-production", async () => {
		process.env["NODE_ENV"] = "development";

		const { createProductionHttpsUrlSchema } = await import(
			"@/modules/kernel/config/https-url-schema"
		);

		const schema = createProductionHttpsUrlSchema({
			envVarName: "TEST_URL",
		});
		const result = schema.safeParse("http://example.com");

		expect(result.success).toBe(true);
	});
});
