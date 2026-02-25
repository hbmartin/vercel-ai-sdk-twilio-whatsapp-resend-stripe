import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("modules/kernel/config/next-runtime", () => {
	const originalNextRuntime = process.env.NEXT_RUNTIME;

	beforeEach(() => {
		vi.resetModules();
		vi.unstubAllEnvs();
		delete process.env.NEXT_RUNTIME;
	});

	afterEach(() => {
		vi.unstubAllEnvs();
		if (originalNextRuntime !== undefined) {
			process.env.NEXT_RUNTIME = originalNextRuntime;
		} else {
			delete process.env.NEXT_RUNTIME;
		}
	});

	it("returns nodejs runtime when configured", async () => {
		vi.stubEnv("NEXT_RUNTIME", "nodejs");

		const { getNextRuntime, isEdgeRuntime, isNodeRuntime } = await import(
			"@/modules/kernel/config/next-runtime"
		);

		expect(getNextRuntime()).toBe("nodejs");
		expect(isNodeRuntime).toBe(true);
		expect(isEdgeRuntime).toBe(false);
	});

	it("returns edge runtime when configured", async () => {
		vi.stubEnv("NEXT_RUNTIME", "edge");

		const { getNextRuntime, isEdgeRuntime, isNodeRuntime } = await import(
			"@/modules/kernel/config/next-runtime"
		);

		expect(getNextRuntime()).toBe("edge");
		expect(isEdgeRuntime).toBe(true);
		expect(isNodeRuntime).toBe(false);
	});

	it("returns undefined when runtime is not set", async () => {
		const { getNextRuntime, isEdgeRuntime, isNodeRuntime } = await import(
			"@/modules/kernel/config/next-runtime"
		);

		expect(getNextRuntime()).toBeUndefined();
		expect(isEdgeRuntime).toBe(false);
		expect(isNodeRuntime).toBe(false);
	});
});
