import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const mockSpan = {
	setAttribute: vi.fn(),
	setStatus: vi.fn(),
	recordException: vi.fn(),
	end: vi.fn(),
};

const mockTracer = {
	startActiveSpan: vi.fn(
		(_name: string, callback: (span: typeof mockSpan) => unknown) =>
			callback(mockSpan),
	),
};

vi.mock("@opentelemetry/api", () => ({
	SpanStatusCode: { OK: 0, ERROR: 2 },
	trace: {
		getTracer: () => mockTracer,
	},
}));

const mockEdgeConfigClient = {
	get: vi.fn(),
};

vi.mock("@vercel/edge-config", () => ({
	createClient: vi.fn(() => mockEdgeConfigClient),
}));

vi.mock("@/modules/kernel/observability", () => ({
	createLogger: () => ({
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
	}),
}));

// Mock server-only to allow tests to run
vi.mock("server-only", () => ({}));

describe("VercelEdgeConfigAdapter", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("getString", () => {
		it("returns the string value when key exists", async () => {
			const { VercelEdgeConfigAdapter } = await import(
				"@/modules/ai/infrastructure/edge-config/adapters/edge-config-adapter"
			);
			const adapter = new VercelEdgeConfigAdapter("test-connection-string");

			mockEdgeConfigClient.get.mockResolvedValue("test-value");

			const result = await adapter.getString("test-key");

			expect(result).toBe("test-value");
			expect(mockEdgeConfigClient.get).toHaveBeenCalledWith("test-key");
			expect(mockSpan.setAttribute).toHaveBeenCalledWith(
				"edgeconfig.key",
				"test-key",
			);
			expect(mockSpan.setAttribute).toHaveBeenCalledWith(
				"edgeconfig.hit",
				true,
			);
			expect(mockSpan.setStatus).toHaveBeenCalledWith({ code: 0 });
			expect(mockSpan.end).toHaveBeenCalled();
		});

		it("returns null when key does not exist", async () => {
			const { VercelEdgeConfigAdapter } = await import(
				"@/modules/ai/infrastructure/edge-config/adapters/edge-config-adapter"
			);
			const adapter = new VercelEdgeConfigAdapter();

			mockEdgeConfigClient.get.mockResolvedValue(undefined);

			const result = await adapter.getString("missing-key");

			expect(result).toBeNull();
			expect(mockSpan.setAttribute).toHaveBeenCalledWith(
				"edgeconfig.hit",
				false,
			);
		});

		it("returns null when value is not a string", async () => {
			const { VercelEdgeConfigAdapter } = await import(
				"@/modules/ai/infrastructure/edge-config/adapters/edge-config-adapter"
			);
			const adapter = new VercelEdgeConfigAdapter();

			mockEdgeConfigClient.get.mockResolvedValue({ not: "a string" });

			const result = await adapter.getString("object-key");

			expect(result).toBeNull();
			expect(mockSpan.setAttribute).toHaveBeenCalledWith(
				"edgeconfig.validation_error",
				true,
			);
			expect(mockSpan.setStatus).toHaveBeenCalledWith({ code: 2 });
		});

		it("returns null and logs error when client throws", async () => {
			const { VercelEdgeConfigAdapter } = await import(
				"@/modules/ai/infrastructure/edge-config/adapters/edge-config-adapter"
			);
			const adapter = new VercelEdgeConfigAdapter();

			const error = new Error("Network error");
			mockEdgeConfigClient.get.mockRejectedValue(error);

			const result = await adapter.getString("error-key");

			expect(result).toBeNull();
			expect(mockSpan.recordException).toHaveBeenCalledWith(error);
			expect(mockSpan.setStatus).toHaveBeenCalledWith({ code: 2 });
		});
	});

	describe("get (typed with Zod)", () => {
		const testSchema = z.object({
			name: z.string(),
			count: z.number(),
		});

		it("returns validated value when schema matches", async () => {
			const { VercelEdgeConfigAdapter } = await import(
				"@/modules/ai/infrastructure/edge-config/adapters/edge-config-adapter"
			);
			const adapter = new VercelEdgeConfigAdapter();

			const rawValue = { name: "test", count: 42 };
			mockEdgeConfigClient.get.mockResolvedValue(rawValue);

			const result = await adapter.get("typed-key", testSchema);

			expect(result).toEqual(rawValue);
			expect(mockSpan.setAttribute).toHaveBeenCalledWith(
				"edgeconfig.hit",
				true,
			);
		});

		it("returns null when key does not exist", async () => {
			const { VercelEdgeConfigAdapter } = await import(
				"@/modules/ai/infrastructure/edge-config/adapters/edge-config-adapter"
			);
			const adapter = new VercelEdgeConfigAdapter();

			mockEdgeConfigClient.get.mockResolvedValue(undefined);

			const result = await adapter.get("missing-typed-key", testSchema);

			expect(result).toBeNull();
			expect(mockSpan.setAttribute).toHaveBeenCalledWith(
				"edgeconfig.hit",
				false,
			);
		});

		it("returns null when validation fails", async () => {
			const { VercelEdgeConfigAdapter } = await import(
				"@/modules/ai/infrastructure/edge-config/adapters/edge-config-adapter"
			);
			const adapter = new VercelEdgeConfigAdapter();

			mockEdgeConfigClient.get.mockResolvedValue({ name: "test" }); // missing count

			const result = await adapter.get("invalid-typed-key", testSchema);

			expect(result).toBeNull();
			expect(mockSpan.setAttribute).toHaveBeenCalledWith(
				"edgeconfig.validation_error",
				true,
			);
		});

		it("returns null when client throws", async () => {
			const { VercelEdgeConfigAdapter } = await import(
				"@/modules/ai/infrastructure/edge-config/adapters/edge-config-adapter"
			);
			const adapter = new VercelEdgeConfigAdapter();

			mockEdgeConfigClient.get.mockRejectedValue(new Error("Network error"));

			const result = await adapter.get("error-typed-key", testSchema);

			expect(result).toBeNull();
			expect(mockSpan.setStatus).toHaveBeenCalledWith({ code: 2 });
		});
	});

	describe("isEnabled (feature flags)", () => {
		it("returns true when flag is enabled", async () => {
			const { VercelEdgeConfigAdapter } = await import(
				"@/modules/ai/infrastructure/edge-config/adapters/edge-config-adapter"
			);
			const adapter = new VercelEdgeConfigAdapter();

			mockEdgeConfigClient.get.mockResolvedValue(true);

			const result = await adapter.isEnabled("feature-enabled");

			expect(result).toBe(true);
			expect(mockSpan.setAttribute).toHaveBeenCalledWith(
				"edgeconfig.flag",
				"feature-enabled",
			);
			expect(mockSpan.setAttribute).toHaveBeenCalledWith(
				"edgeconfig.enabled",
				true,
			);
		});

		it("returns false when flag is disabled", async () => {
			const { VercelEdgeConfigAdapter } = await import(
				"@/modules/ai/infrastructure/edge-config/adapters/edge-config-adapter"
			);
			const adapter = new VercelEdgeConfigAdapter();

			mockEdgeConfigClient.get.mockResolvedValue(false);

			const result = await adapter.isEnabled("feature-disabled");

			expect(result).toBe(false);
			expect(mockSpan.setAttribute).toHaveBeenCalledWith(
				"edgeconfig.enabled",
				false,
			);
		});

		it("returns false when flag does not exist (fails closed)", async () => {
			const { VercelEdgeConfigAdapter } = await import(
				"@/modules/ai/infrastructure/edge-config/adapters/edge-config-adapter"
			);
			const adapter = new VercelEdgeConfigAdapter();

			mockEdgeConfigClient.get.mockResolvedValue(undefined);

			const result = await adapter.isEnabled("feature-missing");

			expect(result).toBe(false);
		});

		it("returns false when client throws (fails closed)", async () => {
			const { VercelEdgeConfigAdapter } = await import(
				"@/modules/ai/infrastructure/edge-config/adapters/edge-config-adapter"
			);
			const adapter = new VercelEdgeConfigAdapter();

			mockEdgeConfigClient.get.mockRejectedValue(new Error("Network error"));

			const result = await adapter.isEnabled("feature-error");

			expect(result).toBe(false);
			expect(mockSpan.setStatus).toHaveBeenCalledWith({ code: 2 });
		});

		it("returns false when value is not a boolean", async () => {
			const { VercelEdgeConfigAdapter } = await import(
				"@/modules/ai/infrastructure/edge-config/adapters/edge-config-adapter"
			);
			const adapter = new VercelEdgeConfigAdapter();

			mockEdgeConfigClient.get.mockResolvedValue("true"); // string, not boolean

			const result = await adapter.isEnabled("feature-string");

			expect(result).toBe(false);
		});
	});
});
