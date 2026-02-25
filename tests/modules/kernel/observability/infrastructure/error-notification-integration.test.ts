import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/kernel/config/environment", () => ({
	nodeEnv: "test",
	vercelEnv: "test",
}));

vi.mock("@/modules/kernel/observability/console-log", () => ({
	logToConsole: vi.fn(),
}));

vi.mock("@/modules/kernel/observability/sentry-capture", () => ({
	captureToSentry: vi.fn(),
}));

const mockNotifyError = vi.fn();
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

describe("error notification integration", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("error log triggers notifyError", () => {
		it("calls notifyError on error log", () => {
			log("test-service", "error", { event: "test.error" });

			expect(mockNotifyError).toHaveBeenCalledWith({
				service: "test-service",
				fields: { event: "test.error" },
				requestId: undefined,
				userId: undefined,
				chatId: undefined,
			});
		});

		it("does not call notifyError on non-error levels", () => {
			log("test", "debug", { event: "test.debug" });
			log("test", "info", { event: "test.info" });
			log("test", "warn", { event: "test.warn" });

			expect(mockNotifyError).not.toHaveBeenCalled();
		});

		it("passes enriched context from request context", () => {
			const ctx = createRequestContext({
				service: "test",
				requestId: "req-123",
				userId: "user-456",
				chatId: "chat-789",
			});

			runWithContext(ctx, () => {
				log("test-service", "error", { event: "test.error" });
			});

			expect(mockNotifyError).toHaveBeenCalledWith({
				service: "test-service",
				fields: { event: "test.error" },
				requestId: "req-123",
				userId: "user-456",
				chatId: "chat-789",
			});
		});

		it("passes full log fields", () => {
			log("test-service", "error", {
				event: "test.error",
				error: "Something went wrong",
				details: { code: "ERR_001" },
			});

			expect(mockNotifyError).toHaveBeenCalledWith(
				expect.objectContaining({
					fields: {
						event: "test.error",
						error: "Something went wrong",
						details: { code: "ERR_001" },
					},
				}),
			);
		});
	});

	describe("createLogger with notifyError", () => {
		it("calls notifyError when using logger.error()", () => {
			const logger = createLogger("my-service");

			logger.error({ event: "logger.error.event" });

			expect(mockNotifyError).toHaveBeenCalledWith(
				expect.objectContaining({
					service: "my-service",
					fields: { event: "logger.error.event" },
				}),
			);
		});

		it("does not call notifyError for logger.info()", () => {
			const logger = createLogger("my-service");

			logger.info({ event: "logger.info.event" });

			expect(mockNotifyError).not.toHaveBeenCalled();
		});
	});

	describe("feedback loop prevention", () => {
		it("does not call notifyError for notifications service errors", () => {
			log("notifications", "error", {
				event: "notifications.send_failed",
			});

			expect(mockNotifyError).not.toHaveBeenCalled();
		});

		it("does not call notifyError for notifications.pushover service errors", () => {
			log("notifications.pushover", "error", {
				event: "notifications.pushover.send_failed",
			});

			expect(mockNotifyError).not.toHaveBeenCalled();
		});

		it("does not call notifyError for notifications.noop service errors", () => {
			log("notifications.noop", "error", {
				event: "notifications.noop.error",
			});

			expect(mockNotifyError).not.toHaveBeenCalled();
		});

		it("calls notifyError for non-notifications services", () => {
			log("whatsapp", "error", { event: "whatsapp.send_failed" });

			expect(mockNotifyError).toHaveBeenCalled();
		});
	});
});
