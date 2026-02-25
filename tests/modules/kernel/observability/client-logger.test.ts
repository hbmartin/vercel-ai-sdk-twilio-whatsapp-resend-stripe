import { SpanStatusCode } from "@opentelemetry/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Mock console-log module
const mockLogToConsole = vi.fn();
vi.mock("@/modules/kernel/observability/console-log", () => ({
	logToConsole: (...args: unknown[]) => mockLogToConsole(...args),
}));

// Mock Sentry capture module
const mockCaptureToSentry = vi.fn();
vi.mock("@/modules/kernel/observability/sentry-capture", () => ({
	captureToSentry: (...args: unknown[]) => mockCaptureToSentry(...args),
}));

// Mock OpenTelemetry - the mock object must be created inside vi.mock
vi.mock("@opentelemetry/api", () => {
	const mockSpan = {
		end: vi.fn(),
		setStatus: vi.fn(),
		setAttribute: vi.fn(),
		recordException: vi.fn(),
		spanContext: () => ({ traceId: "test-trace-id", spanId: "test-span-id" }),
	};
	const mockTracer = {
		startActiveSpan: vi.fn(
			(
				_name: string,
				_options: unknown,
				fn: (span: typeof mockSpan) => unknown,
			) => fn(mockSpan),
		),
	};

	return {
		trace: {
			getTracer: () => mockTracer,
			getActiveSpan: () => mockSpan,
		},
		SpanStatusCode: {
			OK: 1,
			ERROR: 2,
		},
	};
});

import { trace } from "@opentelemetry/api";
import { createClientLogger } from "@/modules/kernel/observability/client-logger";

// Get the mock span from the tracer for assertions
function getMockSpan() {
	return trace.getActiveSpan() as unknown as {
		end: ReturnType<typeof vi.fn>;
		setStatus: ReturnType<typeof vi.fn>;
		setAttribute: ReturnType<typeof vi.fn>;
		recordException: ReturnType<typeof vi.fn>;
	};
}

function getMockStartActiveSpan() {
	const tracer = trace.getTracer("test");
	return tracer.startActiveSpan as ReturnType<typeof vi.fn>;
}

describe("modules/kernel/observability/client-logger", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("createClientLogger", () => {
		it("creates a logger with all level methods", () => {
			const logger = createClientLogger("test-service");

			expect(logger.debug).toBeInstanceOf(Function);
			expect(logger.info).toBeInstanceOf(Function);
			expect(logger.warn).toBeInstanceOf(Function);
			expect(logger.error).toBeInstanceOf(Function);
			expect(logger.withSpan).toBeInstanceOf(Function);
		});

		it("logs with the correct service name", () => {
			const logger = createClientLogger("my-service");

			logger.info({ event: "test.event" });

			expect(mockLogToConsole).toHaveBeenCalledWith(
				"my-service",
				"info",
				expect.objectContaining({
					service: "my-service",
				}),
				"test.event",
			);
		});
	});

	describe("log levels", () => {
		it("logs debug events", () => {
			const logger = createClientLogger("test");

			logger.debug({ event: "test.debug" });

			expect(mockLogToConsole).toHaveBeenCalledWith(
				"test",
				"debug",
				expect.objectContaining({
					service: "test",
					event: "test.debug",
				}),
				"test.debug",
			);
		});

		it("logs info events", () => {
			const logger = createClientLogger("test");

			logger.info({ event: "test.info" });

			expect(mockLogToConsole).toHaveBeenCalledWith(
				"test",
				"info",
				expect.objectContaining({
					service: "test",
					event: "test.info",
				}),
				"test.info",
			);
		});

		it("logs warn events", () => {
			const logger = createClientLogger("test");

			logger.warn({ event: "test.warn" });

			expect(mockLogToConsole).toHaveBeenCalledWith(
				"test",
				"warn",
				expect.objectContaining({
					service: "test",
					event: "test.warn",
				}),
				"test.warn",
			);
		});

		it("logs error events", () => {
			const logger = createClientLogger("test");

			logger.error({ event: "test.error" });

			expect(mockLogToConsole).toHaveBeenCalledWith(
				"test",
				"error",
				expect.objectContaining({
					service: "test",
					event: "test.error",
				}),
				"test.error",
			);
		});
	});

	describe("log enrichment", () => {
		it("enriches logs with timestamp", () => {
			const logger = createClientLogger("test");

			logger.info({ event: "test.event" });

			expect(mockLogToConsole).toHaveBeenCalledWith(
				"test",
				"info",
				expect.objectContaining({
					timestamp: expect.any(String),
				}),
				"test.event",
			);
		});

		it("enriches logs with traceId from active span", () => {
			const logger = createClientLogger("test");

			logger.info({ event: "test.event" });

			expect(mockLogToConsole).toHaveBeenCalledWith(
				"test",
				"info",
				expect.objectContaining({
					traceId: "test-trace-id",
					spanId: "test-span-id",
				}),
				"test.event",
			);
		});
	});

	describe("Sentry integration", () => {
		it("calls captureToSentry for error level", () => {
			const logger = createClientLogger("test");

			logger.error({ event: "test.error" });

			expect(mockCaptureToSentry).toHaveBeenCalledWith(
				"test",
				expect.objectContaining({ service: "test" }),
				{ event: "test.error" },
				{ environment: "client" },
			);
		});

		it("passes traceId to Sentry context", () => {
			const logger = createClientLogger("test");

			logger.error({ event: "test.error" });

			expect(mockCaptureToSentry).toHaveBeenCalledWith(
				"test",
				expect.objectContaining({ traceId: "test-trace-id" }),
				expect.any(Object),
				expect.any(Object),
			);
		});

		it("passes userId to Sentry context", () => {
			const logger = createClientLogger("test");

			logger.error({ event: "test.error", userId: "user-123" });

			expect(mockCaptureToSentry).toHaveBeenCalledWith(
				"test",
				expect.objectContaining({ userId: "user-123" }),
				expect.any(Object),
				expect.any(Object),
			);
		});

		it("passes chatId to Sentry context", () => {
			const logger = createClientLogger("test");

			logger.error({ event: "test.error", chatId: "chat-456" });

			expect(mockCaptureToSentry).toHaveBeenCalledWith(
				"test",
				expect.objectContaining({ chatId: "chat-456" }),
				expect.any(Object),
				expect.any(Object),
			);
		});

		it("does not call Sentry for non-error levels", () => {
			const logger = createClientLogger("test");

			logger.info({ event: "test.info" });
			logger.warn({ event: "test.warn" });
			logger.debug({ event: "test.debug" });

			expect(mockCaptureToSentry).not.toHaveBeenCalled();
		});
	});

	describe("withSpan", () => {
		it("creates a span with service prefix", () => {
			const logger = createClientLogger("test-service");

			logger.withSpan("operation", () => "result");

			const mockStartActiveSpan = getMockStartActiveSpan();
			expect(mockStartActiveSpan).toHaveBeenCalledWith(
				"test-service.operation",
				expect.objectContaining({ attributes: { service: "test-service" } }),
				expect.any(Function),
			);
		});

		it("passes custom attributes to span", () => {
			const logger = createClientLogger("test");

			logger.withSpan("operation", () => "result", { key: "value" });

			const mockStartActiveSpan = getMockStartActiveSpan();
			expect(mockStartActiveSpan).toHaveBeenCalledWith(
				"test.operation",
				expect.objectContaining({
					attributes: { service: "test", key: "value" },
				}),
				expect.any(Function),
			);
		});

		it("returns the result of the function", () => {
			const logger = createClientLogger("test");

			const result = logger.withSpan("operation", () => "expected-result");

			expect(result).toBe("expected-result");
		});

		it("sets OK status and ends span on success", () => {
			const logger = createClientLogger("test");

			logger.withSpan("operation", () => "result");

			const mockSpan = getMockSpan();
			expect(mockSpan.setStatus).toHaveBeenCalledWith({
				code: SpanStatusCode.OK,
			});
			expect(mockSpan.end).toHaveBeenCalled();
		});

		it("sets ERROR status and records exception on throw", () => {
			const logger = createClientLogger("test");
			const testError = new Error("Test error");

			expect(() => {
				logger.withSpan("operation", () => {
					throw testError;
				});
			}).toThrow(testError);

			const mockSpan = getMockSpan();
			expect(mockSpan.setStatus).toHaveBeenCalledWith({
				code: SpanStatusCode.ERROR,
				message: "Test error",
			});
			expect(mockSpan.recordException).toHaveBeenCalledWith(testError);
			expect(mockSpan.end).toHaveBeenCalled();
		});

		it("handles async functions that resolve", async () => {
			const logger = createClientLogger("test");

			const result = await logger.withSpan(
				"operation",
				async () => "async-result",
			);

			expect(result).toBe("async-result");
			const mockSpan = getMockSpan();
			expect(mockSpan.setStatus).toHaveBeenCalledWith({
				code: SpanStatusCode.OK,
			});
			expect(mockSpan.end).toHaveBeenCalled();
		});

		it("handles async functions that reject", async () => {
			const logger = createClientLogger("test");
			const testError = new Error("Async error");

			await expect(
				logger.withSpan("operation", async () => {
					throw testError;
				}),
			).rejects.toThrow(testError);

			const mockSpan = getMockSpan();
			expect(mockSpan.setStatus).toHaveBeenCalledWith({
				code: SpanStatusCode.ERROR,
				message: "Async error",
			});
			expect(mockSpan.recordException).toHaveBeenCalledWith(testError);
			expect(mockSpan.end).toHaveBeenCalled();
		});

		it("provides span to the callback function", () => {
			const logger = createClientLogger("test");

			logger.withSpan("operation", (span) => {
				span.setAttribute("custom", "attribute");
				return "result";
			});

			const mockSpan = getMockSpan();
			expect(mockSpan.setAttribute).toHaveBeenCalledWith("custom", "attribute");
		});
	});
});
