import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("modules/ai/config/server", () => {
	beforeEach(() => {
		vi.resetModules();
		process.env["NODE_ENV"] = "test";
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("returns AI config with keys from env", async () => {
		process.env["OPENAI_API_KEY"] = "test-openai-key";
		process.env["ANTHROPIC_API_KEY"] = "test-anthropic-key";

		const { getAiConfig } = await import("@/modules/ai/config");
		const config = getAiConfig();

		expect(config.openAiApiKey).toBe("test-openai-key");
		expect(config.anthropicApiKey).toBe("test-anthropic-key");
		expect(config.hasOpenAiKey).toBe(true);
		expect(config.hasAnthropicKey).toBe(true);
	});

	it("returns cached config on subsequent calls", async () => {
		process.env["OPENAI_API_KEY"] = "test-key";

		const { getAiConfig } = await import("@/modules/ai/config");
		const config1 = getAiConfig();
		const config2 = getAiConfig();

		expect(config1).toBe(config2);
	});

	it("uses AI_GATEWAY_API_KEY as fallback", async () => {
		delete process.env["OPENAI_API_KEY"];
		delete process.env["ANTHROPIC_API_KEY"];
		process.env["AI_GATEWAY_API_KEY"] = "gateway-key";

		const { getAiConfig } = await import("@/modules/ai/config");
		const config = getAiConfig();

		expect(config.aiGatewayApiKey).toBe("gateway-key");
		expect(config.hasOpenAiKey).toBe(true);
		expect(config.hasAnthropicKey).toBe(true);
	});

	it("uses VERCEL_AI_API_KEY as secondary fallback", async () => {
		delete process.env["OPENAI_API_KEY"];
		delete process.env["ANTHROPIC_API_KEY"];
		delete process.env["AI_GATEWAY_API_KEY"];
		process.env["VERCEL_AI_API_KEY"] = "vercel-key";

		const { getAiConfig } = await import("@/modules/ai/config");
		const config = getAiConfig();

		expect(config.aiGatewayApiKey).toBe("vercel-key");
	});

	it("reports missing keys when none are set", async () => {
		delete process.env["OPENAI_API_KEY"];
		delete process.env["ANTHROPIC_API_KEY"];
		delete process.env["AI_GATEWAY_API_KEY"];
		delete process.env["VERCEL_AI_API_KEY"];

		const { getAiConfig } = await import("@/modules/ai/config");
		const config = getAiConfig();

		expect(config.hasOpenAiKey).toBe(false);
		expect(config.hasAnthropicKey).toBe(false);
	});

	describe("getEffectiveOpenAiKey", () => {
		it("returns direct key when set", async () => {
			process.env["OPENAI_API_KEY"] = "direct-openai-key";
			process.env["AI_GATEWAY_API_KEY"] = "gateway-key";

			const { getEffectiveOpenAiKey } = await import("@/modules/ai/config");
			expect(getEffectiveOpenAiKey()).toBe("direct-openai-key");
		});

		it("falls back to gateway key when direct key is not set", async () => {
			delete process.env["OPENAI_API_KEY"];
			process.env["AI_GATEWAY_API_KEY"] = "gateway-key";

			const { getEffectiveOpenAiKey } = await import("@/modules/ai/config");
			expect(getEffectiveOpenAiKey()).toBe("gateway-key");
		});

		it("returns null when no keys are set", async () => {
			delete process.env["OPENAI_API_KEY"];
			delete process.env["AI_GATEWAY_API_KEY"];
			delete process.env["VERCEL_AI_API_KEY"];

			const { getEffectiveOpenAiKey } = await import("@/modules/ai/config");
			expect(getEffectiveOpenAiKey()).toBeNull();
		});
	});

	describe("getEffectiveAnthropicKey", () => {
		it("returns direct key when set", async () => {
			process.env["ANTHROPIC_API_KEY"] = "direct-anthropic-key";
			process.env["AI_GATEWAY_API_KEY"] = "gateway-key";

			const { getEffectiveAnthropicKey } = await import("@/modules/ai/config");
			expect(getEffectiveAnthropicKey()).toBe("direct-anthropic-key");
		});

		it("falls back to gateway key when direct key is not set", async () => {
			delete process.env["ANTHROPIC_API_KEY"];
			process.env["AI_GATEWAY_API_KEY"] = "gateway-key";

			const { getEffectiveAnthropicKey } = await import("@/modules/ai/config");
			expect(getEffectiveAnthropicKey()).toBe("gateway-key");
		});

		it("returns null when no keys are set", async () => {
			delete process.env["ANTHROPIC_API_KEY"];
			delete process.env["AI_GATEWAY_API_KEY"];
			delete process.env["VERCEL_AI_API_KEY"];

			const { getEffectiveAnthropicKey } = await import("@/modules/ai/config");
			expect(getEffectiveAnthropicKey()).toBeNull();
		});
	});
});
