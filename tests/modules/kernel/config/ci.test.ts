import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("modules/kernel/config/ci", () => {
	beforeEach(() => {
		vi.resetModules();
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("returns CI value and marks CI as true when set", async () => {
		process.env.CI = "true";

		const { getCiConfig } = await import("@/modules/kernel/config/ci");
		const config = getCiConfig();

		expect(config.value).toBe("true");
		expect(config.isCi).toBe(true);
	});

	it("returns undefined value and false when CI is not set", async () => {
		delete process.env.CI;

		const { getCiConfig } = await import("@/modules/kernel/config/ci");
		const config = getCiConfig();

		expect(config.value).toBeUndefined();
		expect(config.isCi).toBe(false);
	});
});
