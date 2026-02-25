import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	createBrowserTelemetryConfig,
	type Environment,
} from "@/modules/kernel/observability/browser/browser-telemetry-config";

describe("modules/kernel/observability/browser/browser-telemetry-config", () => {
	describe("createBrowserTelemetryConfig", () => {
		it("creates production config with correct defaults", () => {
			const config = createBrowserTelemetryConfig("production");

			expect(config.serviceName).toBe("ai-chatbot-browser");
			expect(config.otlpEndpoint).toBe("");
			expect(config.sampleRate).toBe(0.1);
			expect(config.enabled).toBe(true);
			expect(config.useConsoleExporter).toBe(false);
			expect(config.propagateTraceHeaderCorsUrls.length).toBeGreaterThanOrEqual(
				2,
			);
		});

		it("creates development config with correct defaults", () => {
			const config = createBrowserTelemetryConfig("development");

			expect(config.serviceName).toBe("ai-chatbot-browser");
			expect(config.otlpEndpoint).toBe("");
			expect(config.sampleRate).toBe(1.0);
			expect(config.enabled).toBe(true);
			expect(config.useConsoleExporter).toBe(true);
		});

		it("creates test config with correct defaults", () => {
			const config = createBrowserTelemetryConfig("test");

			expect(config.serviceName).toBe("ai-chatbot-browser");
			expect(config.otlpEndpoint).toBe("");
			expect(config.sampleRate).toBe(0);
			expect(config.enabled).toBe(false);
			expect(config.useConsoleExporter).toBe(false);
		});

		it("includes propagateTraceHeaderCorsUrls for all environments", () => {
			const environments: Environment[] = ["production", "development", "test"];

			for (const env of environments) {
				const config = createBrowserTelemetryConfig(env);
				expect(config.propagateTraceHeaderCorsUrls).toBeInstanceOf(Array);
				expect(config.propagateTraceHeaderCorsUrls.length).toBeGreaterThan(0);
			}
		});

		it("cors urls match expected patterns", () => {
			const config = createBrowserTelemetryConfig("production");
			const urls = config.propagateTraceHeaderCorsUrls;

			expect(urls[0].test("http://localhost:3000")).toBe(true);
			expect(urls[0].test("https://localhost")).toBe(true);
			expect(urls[1].test("https://my-app.vercel.app")).toBe(true);
		});
	});

	describe("production URL pattern", () => {
		const originalEnv = process.env;

		beforeEach(() => {
			vi.resetModules();
			process.env = { ...originalEnv };
		});

		afterEach(() => {
			process.env = originalEnv;
		});

		it("includes production URL pattern when VERCEL_PROJECT_PRODUCTION_URL is set", async () => {
			process.env.VERCEL_PROJECT_PRODUCTION_URL = "myapp.example.com";

			const { createBrowserTelemetryConfig } = await import(
				"@/modules/kernel/observability/browser/browser-telemetry-config"
			);
			const config = createBrowserTelemetryConfig("production");
			const urls = config.propagateTraceHeaderCorsUrls;

			expect(urls).toHaveLength(3);
			expect(urls[2].test("https://myapp.example.com")).toBe(true);
			expect(urls[2].test("http://myapp.example.com")).toBe(true);
		});

		it("escapes special regex characters in production URL", async () => {
			process.env.VERCEL_PROJECT_PRODUCTION_URL = "my-app.example.com";

			const { createBrowserTelemetryConfig } = await import(
				"@/modules/kernel/observability/browser/browser-telemetry-config"
			);
			const config = createBrowserTelemetryConfig("production");
			const urls = config.propagateTraceHeaderCorsUrls;

			expect(urls[2].test("https://my-app.example.com")).toBe(true);
			expect(urls[2].test("https://my-appXexample.com")).toBe(false);
		});

		it("has only 2 patterns when VERCEL_PROJECT_PRODUCTION_URL is not set", async () => {
			delete process.env.VERCEL_PROJECT_PRODUCTION_URL;

			const { createBrowserTelemetryConfig } = await import(
				"@/modules/kernel/observability/browser/browser-telemetry-config"
			);
			const config = createBrowserTelemetryConfig("production");

			expect(config.propagateTraceHeaderCorsUrls).toHaveLength(2);
		});
	});

	describe("environment variable overrides", () => {
		const originalEnv = process.env;

		beforeEach(() => {
			vi.resetModules();
			process.env = { ...originalEnv };
		});

		afterEach(() => {
			process.env = originalEnv;
		});

		it("overrides enabled from NEXT_PUBLIC_OTEL_ENABLED=true", async () => {
			process.env.NEXT_PUBLIC_OTEL_ENABLED = "true";

			const { createBrowserTelemetryConfig } = await import(
				"@/modules/kernel/observability/browser/browser-telemetry-config"
			);
			const config = createBrowserTelemetryConfig("test");

			expect(config.enabled).toBe(true);
		});

		it("overrides enabled from NEXT_PUBLIC_OTEL_ENABLED=false", async () => {
			process.env.NEXT_PUBLIC_OTEL_ENABLED = "false";

			const { createBrowserTelemetryConfig } = await import(
				"@/modules/kernel/observability/browser/browser-telemetry-config"
			);
			const config = createBrowserTelemetryConfig("production");

			expect(config.enabled).toBe(false);
		});

		it("overrides sampleRate from NEXT_PUBLIC_OTEL_SAMPLE_RATE", async () => {
			process.env.NEXT_PUBLIC_OTEL_SAMPLE_RATE = "0.5";

			const { createBrowserTelemetryConfig } = await import(
				"@/modules/kernel/observability/browser/browser-telemetry-config"
			);
			const config = createBrowserTelemetryConfig("production");

			expect(config.sampleRate).toBe(0.5);
		});

		it("preserves base config when env vars not set", async () => {
			delete process.env.NEXT_PUBLIC_OTEL_ENABLED;
			delete process.env.NEXT_PUBLIC_OTEL_SAMPLE_RATE;

			const { createBrowserTelemetryConfig } = await import(
				"@/modules/kernel/observability/browser/browser-telemetry-config"
			);
			const config = createBrowserTelemetryConfig("production");

			expect(config.enabled).toBe(true);
			expect(config.sampleRate).toBe(0.1);
		});

		it("clamps sample rate to [0,1] range when out of bounds", async () => {
			process.env.NEXT_PUBLIC_OTEL_SAMPLE_RATE = "1.5";

			const { createBrowserTelemetryConfig } = await import(
				"@/modules/kernel/observability/browser/browser-telemetry-config"
			);
			const config = createBrowserTelemetryConfig("production");

			expect(config.sampleRate).toBe(1);
		});

		it("clamps negative sample rate to 0", async () => {
			process.env.NEXT_PUBLIC_OTEL_SAMPLE_RATE = "-0.5";

			const { createBrowserTelemetryConfig } = await import(
				"@/modules/kernel/observability/browser/browser-telemetry-config"
			);
			const config = createBrowserTelemetryConfig("production");

			expect(config.sampleRate).toBe(0);
		});

		it("falls back to base config when sample rate is invalid", async () => {
			process.env.NEXT_PUBLIC_OTEL_SAMPLE_RATE = "invalid";

			const { createBrowserTelemetryConfig } = await import(
				"@/modules/kernel/observability/browser/browser-telemetry-config"
			);
			const config = createBrowserTelemetryConfig("production");

			expect(config.sampleRate).toBe(0.1);
		});

		it("falls back to base config when sample rate is NaN", async () => {
			process.env.NEXT_PUBLIC_OTEL_SAMPLE_RATE = "NaN";

			const { createBrowserTelemetryConfig } = await import(
				"@/modules/kernel/observability/browser/browser-telemetry-config"
			);
			const config = createBrowserTelemetryConfig("production");

			expect(config.sampleRate).toBe(0.1);
		});

		it("falls back to base config when sample rate is Infinity", async () => {
			process.env.NEXT_PUBLIC_OTEL_SAMPLE_RATE = "Infinity";

			const { createBrowserTelemetryConfig } = await import(
				"@/modules/kernel/observability/browser/browser-telemetry-config"
			);
			const config = createBrowserTelemetryConfig("production");

			expect(config.sampleRate).toBe(0.1);
		});
	});
});
