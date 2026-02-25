import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserTelemetryConfig } from "@/modules/kernel/observability/browser/browser-telemetry-config";

const mockRegister = vi.fn();
const mockShutdown = vi.fn().mockResolvedValue(undefined);
let capturedConfig: { spanProcessors?: unknown[] } | undefined;

vi.mock("@opentelemetry/sdk-trace-web", () => ({
	WebTracerProvider: class MockWebTracerProvider {
		register = mockRegister;
		shutdown = mockShutdown;
		constructor(config: { spanProcessors?: unknown[] }) {
			capturedConfig = config;
		}
	},
}));

vi.mock("@opentelemetry/context-zone", () => ({
	ZoneContextManager: class MockZoneContextManager {},
}));

vi.mock("@opentelemetry/exporter-trace-otlp-http", () => ({
	OTLPTraceExporter: class MockOTLPTraceExporter {
		options: { url: string };
		constructor(options: { url: string }) {
			this.options = options;
		}
	},
}));

vi.mock("@opentelemetry/instrumentation", () => ({
	registerInstrumentations: vi.fn(),
}));

vi.mock("@opentelemetry/instrumentation-document-load", () => ({
	DocumentLoadInstrumentation: class MockDocumentLoadInstrumentation {},
}));

vi.mock("@opentelemetry/instrumentation-fetch", () => ({
	FetchInstrumentation: class MockFetchInstrumentation {
		options: unknown;
		constructor(options: unknown) {
			this.options = options;
		}
	},
}));

vi.mock("@opentelemetry/instrumentation-user-interaction", () => ({
	UserInteractionInstrumentation: class MockUserInteractionInstrumentation {
		options: unknown;
		constructor(options: unknown) {
			this.options = options;
		}
	},
}));

vi.mock("@opentelemetry/resources", () => ({
	resourceFromAttributes: (attributes: unknown) => ({ attributes }),
}));

vi.mock("@opentelemetry/sdk-trace-base", () => ({
	BatchSpanProcessor: class MockBatchSpanProcessor {
		exporter: unknown;
		constructor(exporter: unknown) {
			this.exporter = exporter;
		}
	},
	ConsoleSpanExporter: class MockConsoleSpanExporter {},
	ParentBasedSampler: class MockParentBasedSampler {
		options: unknown;
		constructor(options: unknown) {
			this.options = options;
		}
	},
	TraceIdRatioBasedSampler: class MockTraceIdRatioBasedSampler {
		ratio: number;
		constructor(ratio: number) {
			this.ratio = ratio;
		}
	},
}));

vi.mock("@opentelemetry/core", () => ({
	CompositePropagator: class MockCompositePropagator {
		options: unknown;
		constructor(options: unknown) {
			this.options = options;
		}
	},
	W3CBaggagePropagator: class MockW3CBaggagePropagator {},
	W3CTraceContextPropagator: class MockW3CTraceContextPropagator {},
}));

vi.mock("@opentelemetry/semantic-conventions", () => ({
	ATTR_SERVICE_NAME: "service.name",
}));

function createTestConfig(
	overrides: Partial<BrowserTelemetryConfig> = {},
): BrowserTelemetryConfig {
	return {
		serviceName: "test-service",
		otlpEndpoint: "https://otel.test/v1/traces",
		sampleRate: 0.5,
		propagateTraceHeaderCorsUrls: [/localhost/],
		enabled: true,
		useConsoleExporter: false,
		...overrides,
	};
}

describe("modules/kernel/observability/browser/browser-telemetry", () => {
	beforeEach(async () => {
		vi.resetModules();
		vi.clearAllMocks();
		capturedConfig = undefined;
		mockRegister.mockClear();
		mockShutdown.mockClear().mockResolvedValue(undefined);
	});

	describe("initBrowserTelemetry", () => {
		it("does not initialize when disabled", async () => {
			const { initBrowserTelemetry, getBrowserTelemetryProvider } =
				await import(
					"@/modules/kernel/observability/browser/browser-telemetry"
				);

			initBrowserTelemetry(createTestConfig({ enabled: false }));

			expect(getBrowserTelemetryProvider()).toBeUndefined();
		});

		it("does not initialize on server (no window)", async () => {
			const originalWindow = global.window;
			// @ts-expect-error - intentionally setting window to undefined for test
			delete global.window;

			const { initBrowserTelemetry, getBrowserTelemetryProvider } =
				await import(
					"@/modules/kernel/observability/browser/browser-telemetry"
				);

			initBrowserTelemetry(createTestConfig());

			expect(getBrowserTelemetryProvider()).toBeUndefined();

			global.window = originalWindow;
		});

		it("creates and registers provider when enabled", async () => {
			const { initBrowserTelemetry, getBrowserTelemetryProvider } =
				await import(
					"@/modules/kernel/observability/browser/browser-telemetry"
				);

			initBrowserTelemetry(createTestConfig());

			expect(getBrowserTelemetryProvider()).toBeDefined();
			expect(mockRegister).toHaveBeenCalled();
		});

		it("adds span processor when endpoint is provided", async () => {
			const { initBrowserTelemetry } = await import(
				"@/modules/kernel/observability/browser/browser-telemetry"
			);

			initBrowserTelemetry(createTestConfig({ otlpEndpoint: "https://test" }));

			expect(capturedConfig?.spanProcessors).toHaveLength(1);
		});

		it("adds console span processor when useConsoleExporter is true", async () => {
			const { initBrowserTelemetry } = await import(
				"@/modules/kernel/observability/browser/browser-telemetry"
			);

			initBrowserTelemetry(
				createTestConfig({ useConsoleExporter: true, otlpEndpoint: "" }),
			);

			expect(capturedConfig?.spanProcessors).toHaveLength(1);
		});

		it("adds both processors when both are configured", async () => {
			const { initBrowserTelemetry } = await import(
				"@/modules/kernel/observability/browser/browser-telemetry"
			);

			initBrowserTelemetry(
				createTestConfig({
					useConsoleExporter: true,
					otlpEndpoint: "https://test",
				}),
			);

			expect(capturedConfig?.spanProcessors).toHaveLength(2);
		});

		it("registers instrumentations", async () => {
			const { registerInstrumentations } = await import(
				"@opentelemetry/instrumentation"
			);
			const { initBrowserTelemetry } = await import(
				"@/modules/kernel/observability/browser/browser-telemetry"
			);

			initBrowserTelemetry(createTestConfig());

			expect(registerInstrumentations).toHaveBeenCalledWith(
				expect.objectContaining({
					tracerProvider: expect.anything(),
					instrumentations: expect.any(Array),
				}),
			);
		});

		it("only initializes once", async () => {
			const { initBrowserTelemetry } = await import(
				"@/modules/kernel/observability/browser/browser-telemetry"
			);

			initBrowserTelemetry(createTestConfig());
			initBrowserTelemetry(createTestConfig());

			expect(mockRegister).toHaveBeenCalledTimes(1);
		});
	});

	describe("shutdownBrowserTelemetry", () => {
		it("shuts down provider when initialized", async () => {
			const { initBrowserTelemetry, shutdownBrowserTelemetry } = await import(
				"@/modules/kernel/observability/browser/browser-telemetry"
			);

			initBrowserTelemetry(createTestConfig());
			await shutdownBrowserTelemetry();

			expect(mockShutdown).toHaveBeenCalled();
		});

		it("does nothing when not initialized", async () => {
			const { shutdownBrowserTelemetry } = await import(
				"@/modules/kernel/observability/browser/browser-telemetry"
			);

			await shutdownBrowserTelemetry();

			expect(mockShutdown).not.toHaveBeenCalled();
		});
	});

	describe("getBrowserTelemetryProvider", () => {
		it("returns undefined before initialization", async () => {
			const { getBrowserTelemetryProvider } = await import(
				"@/modules/kernel/observability/browser/browser-telemetry"
			);

			expect(getBrowserTelemetryProvider()).toBeUndefined();
		});

		it("returns provider after initialization", async () => {
			const { initBrowserTelemetry, getBrowserTelemetryProvider } =
				await import(
					"@/modules/kernel/observability/browser/browser-telemetry"
				);

			initBrowserTelemetry(createTestConfig());

			expect(getBrowserTelemetryProvider()).toBeDefined();
		});
	});
});
