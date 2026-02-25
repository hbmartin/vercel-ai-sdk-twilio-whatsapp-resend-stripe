import { beforeEach, describe, expect, it, vi } from "vitest";

// Mock config module before importing logger
vi.mock("@/modules/kernel/config/environment", () => ({
	nodeEnv: "test",
	vercelEnv: "test",
}));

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

const mockNotifyError = vi.fn();
// Mock error notification module
vi.mock("@/modules/kernel/observability/error-notification", () => ({
	createErrorNotifier: vi.fn(() => ({
		notify: (...args: unknown[]) => mockNotifyError(...args),
	})),
}));

import {
	createLogger,
	createRequestContext,
	log,
	runWithContext,
} from "@/modules/kernel/observability";

describe("modules/kernel/observability/logger", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("log", () => {
		describe("log levels", () => {
			it("logs debug events", () => {
				log("test", "debug", { event: "test.debug" });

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
				log("test", "info", { event: "test.info" });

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
				log("test", "warn", { event: "test.warn" });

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
				log("test", "error", { event: "test.error" });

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

		describe("context enrichment", () => {
			it("enriches logs with requestId from context", () => {
				const ctx = createRequestContext({
					service: "test",
					requestId: "ctx-req-id",
				});

				runWithContext(ctx, () => {
					log("test", "info", { event: "test.event" });
				});

				expect(mockLogToConsole).toHaveBeenCalledWith(
					"test",
					"info",
					expect.objectContaining({
						requestId: "ctx-req-id",
					}),
					"test.event",
				);
			});

			it("enriches logs with userId from context", () => {
				const ctx = createRequestContext({
					service: "test",
					userId: "user-123",
				});

				runWithContext(ctx, () => {
					log("test", "info", { event: "test.event" });
				});

				expect(mockLogToConsole).toHaveBeenCalledWith(
					"test",
					"info",
					expect.objectContaining({
						userId: "user-123",
					}),
					"test.event",
				);
			});

			it("enriches logs with chatId from context", () => {
				const ctx = createRequestContext({
					service: "test",
					chatId: "chat-456",
				});

				runWithContext(ctx, () => {
					log("test", "info", { event: "test.event" });
				});

				expect(mockLogToConsole).toHaveBeenCalledWith(
					"test",
					"info",
					expect.objectContaining({
						chatId: "chat-456",
					}),
					"test.event",
				);
			});

			it("field values override context values when both provided", () => {
				const ctx = createRequestContext({
					service: "test",
					requestId: "ctx-req-id",
					userId: "ctx-user",
				});

				runWithContext(ctx, () => {
					log("test", "info", {
						event: "test.event",
						requestId: "field-req-id",
						userId: "field-user",
					});
				});

				// Field values should override context values
				expect(mockLogToConsole).toHaveBeenCalledWith(
					"test",
					"info",
					expect.objectContaining({
						requestId: "field-req-id",
						userId: "field-user",
					}),
					"test.event",
				);
			});
		});

		describe("Sentry integration", () => {
			it("calls captureToSentry for error level", () => {
				log("test", "error", { event: "test.error" });

				expect(mockCaptureToSentry).toHaveBeenCalledWith(
					"test",
					expect.objectContaining({ service: "test" }),
					{ event: "test.error" },
					{ nodeEnv: "test", vercelEnv: "test" },
				);
			});

			it("passes requestId to Sentry context", () => {
				const ctx = createRequestContext({
					service: "test",
					requestId: "req-123",
				});

				runWithContext(ctx, () => {
					log("test", "error", { event: "test.error" });
				});

				expect(mockCaptureToSentry).toHaveBeenCalledWith(
					"test",
					expect.objectContaining({ requestId: "req-123" }),
					expect.any(Object),
					expect.any(Object),
				);
			});

			it("passes userId to Sentry context", () => {
				const ctx = createRequestContext({
					service: "test",
					userId: "user-123",
				});

				runWithContext(ctx, () => {
					log("test", "error", { event: "test.error" });
				});

				expect(mockCaptureToSentry).toHaveBeenCalledWith(
					"test",
					expect.objectContaining({ userId: "user-123" }),
					expect.any(Object),
					expect.any(Object),
				);
			});

			it("passes chatId to Sentry context", () => {
				const ctx = createRequestContext({
					service: "test",
					chatId: "chat-456",
				});

				runWithContext(ctx, () => {
					log("test", "error", { event: "test.error" });
				});

				expect(mockCaptureToSentry).toHaveBeenCalledWith(
					"test",
					expect.objectContaining({ chatId: "chat-456" }),
					expect.any(Object),
					expect.any(Object),
				);
			});

			it("does not call Sentry for non-error levels", () => {
				log("test", "info", { event: "test.info" });
				log("test", "warn", { event: "test.warn" });
				log("test", "debug", { event: "test.debug" });

				expect(mockCaptureToSentry).not.toHaveBeenCalled();
			});
		});
	});

	describe("createLogger", () => {
		it("creates a logger with all level methods", () => {
			const logger = createLogger("test-service");

			expect(logger.debug).toBeInstanceOf(Function);
			expect(logger.info).toBeInstanceOf(Function);
			expect(logger.warn).toBeInstanceOf(Function);
			expect(logger.error).toBeInstanceOf(Function);
		});

		it("logs with the correct service name", () => {
			const logger = createLogger("my-service");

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

		it("debug method logs at debug level", () => {
			const logger = createLogger("test");

			logger.debug({ event: "test.debug" });

			expect(mockLogToConsole).toHaveBeenCalledWith(
				"test",
				"debug",
				expect.any(Object),
				"test.debug",
			);
		});

		it("info method logs at info level", () => {
			const logger = createLogger("test");

			logger.info({ event: "test.info" });

			expect(mockLogToConsole).toHaveBeenCalledWith(
				"test",
				"info",
				expect.any(Object),
				"test.info",
			);
		});

		it("warn method logs at warn level", () => {
			const logger = createLogger("test");

			logger.warn({ event: "test.warn" });

			expect(mockLogToConsole).toHaveBeenCalledWith(
				"test",
				"warn",
				expect.any(Object),
				"test.warn",
			);
		});

		it("error method logs at error level", () => {
			const logger = createLogger("test");

			logger.error({ event: "test.error" });

			expect(mockLogToConsole).toHaveBeenCalledWith(
				"test",
				"error",
				expect.any(Object),
				"test.error",
			);
		});
	});
});
