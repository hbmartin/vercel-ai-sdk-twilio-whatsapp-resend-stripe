import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Helper to set up minimal valid env for module loading
function setupMinimalEnv() {
	process.env["POSTGRES_URL"] = "postgres://test:test@localhost:5432/test";
}

describe("modules/ai/config/providers", () => {
	beforeEach(() => {
		vi.resetModules();
		setupMinimalEnv();
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	describe("myProvider (default export)", () => {
		it("exports myProvider configured with production models", async () => {
			const { myProvider } = await import("@/modules/ai/config/providers");
			expect(myProvider).toBeDefined();
			expect(typeof myProvider.languageModel).toBe("function");
		});
	});

	describe("provider logging", () => {
		it("logs warning when API keys are missing", async () => {
			const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

			// Ensure no API keys are set by deleting them
			delete process.env["OPENAI_API_KEY"];
			delete process.env["ANTHROPIC_API_KEY"];
			delete process.env["AI_GATEWAY_API_KEY"];
			delete process.env["VERCEL_AI_API_KEY"];

			// Import the module to trigger logProviderConfig
			await import("@/modules/ai/config/providers");

			expect(warnSpy).toHaveBeenCalledWith(
				"[ai.providers]",
				expect.objectContaining({
					event: "ai.providers.missing_credentials",
					details: expect.objectContaining({
						hasOpenAiKey: false,
						hasAnthropicKey: false,
					}),
				}),
			);

			warnSpy.mockRestore();
		});

		it("does not log warning when API keys are present", async () => {
			const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

			process.env["OPENAI_API_KEY"] = "test-key";
			process.env["ANTHROPIC_API_KEY"] = "test-key";

			await import("@/modules/ai/config/providers");

			expect(warnSpy).not.toHaveBeenCalled();

			warnSpy.mockRestore();
		});
	});
});
