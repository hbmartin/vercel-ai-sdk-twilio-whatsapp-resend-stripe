import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockLogger = {
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
	debug: vi.fn(),
};

vi.mock("@/modules/kernel/observability", () => ({
	createLogger: () => mockLogger,
}));

let mockConnectionString: string | undefined;

vi.mock("@/modules/ai/config", () => ({
	getEdgeConfigConnectionString: () => mockConnectionString,
}));

describe("edge-config module", () => {
	beforeEach(() => {
		vi.resetModules();
		mockConnectionString = undefined;
		vi.clearAllMocks();
	});

	afterEach(async () => {
		// Reset singleton between tests
		const { resetEdgeConfigInstance } = await import(
			"@/modules/ai/infrastructure/edge-config"
		);
		resetEdgeConfigInstance();
	});

	describe("createEdgeConfigAdapter", () => {
		it("creates a VercelEdgeConfigAdapter", async () => {
			const { createEdgeConfigAdapter } = await import(
				"@/modules/ai/infrastructure/edge-config"
			);

			const adapter = createEdgeConfigAdapter(
				"https://edge-config.vercel.com/ecfg_xxx?token=fake-test",
			);

			expect(adapter).toBeDefined();
			expect(typeof adapter.getString).toBe("function");
			expect(typeof adapter.get).toBe("function");
			expect(typeof adapter.isEnabled).toBe("function");
		});
	});

	describe("getPromptConfig", () => {
		it("returns null fallback config when connection string not configured", async () => {
			mockConnectionString = undefined;

			const { getPromptConfig } = await import(
				"@/modules/ai/infrastructure/edge-config"
			);

			const config = getPromptConfig();

			expect(config).toBeDefined();
			expect(mockLogger.warn).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "edge-config.not-configured",
				}),
			);
		});

		it("returns edge config adapter when connection string is configured", async () => {
			mockConnectionString =
				"https://edge-config.vercel.com/ecfg_xxx?token=fake-test";

			const { getPromptConfig } = await import(
				"@/modules/ai/infrastructure/edge-config"
			);

			const config = getPromptConfig();

			expect(config).toBeDefined();
			expect(mockLogger.warn).not.toHaveBeenCalled();
		});

		it("returns same instance on subsequent calls (singleton)", async () => {
			mockConnectionString = undefined;

			const { getPromptConfig } = await import(
				"@/modules/ai/infrastructure/edge-config"
			);

			const config1 = getPromptConfig();
			const config2 = getPromptConfig();

			expect(config1).toBe(config2);
		});
	});

	describe("resetEdgeConfigInstance", () => {
		it("resets the singleton instance", async () => {
			mockConnectionString = undefined;

			const { getPromptConfig, resetEdgeConfigInstance } = await import(
				"@/modules/ai/infrastructure/edge-config"
			);

			const config1 = getPromptConfig();
			resetEdgeConfigInstance();

			// Clear mock to verify new warn call
			mockLogger.warn.mockClear();

			const config2 = getPromptConfig();

			// Should be different instances after reset
			expect(config1).not.toBe(config2);
			// Should log warning again since it's creating a new instance
			expect(mockLogger.warn).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "edge-config.not-configured",
				}),
			);
		});
	});

	describe("exports", () => {
		it("exports VercelEdgeConfigAdapter", async () => {
			const mod = await import("@/modules/ai/infrastructure/edge-config");
			expect(mod.VercelEdgeConfigAdapter).toBeDefined();
		});
	});
});
