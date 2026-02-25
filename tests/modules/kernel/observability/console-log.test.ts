import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { logToConsole } from "@/modules/kernel/observability/console-log";

describe("modules/kernel/observability/console-log", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	describe("logToConsole", () => {
		it("logs debug events with console.log", () => {
			const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});

			logToConsole("test", "debug", { event: "test.debug" }, "test.debug");

			expect(consoleSpy).toHaveBeenCalledWith(
				"[test]",
				expect.objectContaining({ event: "test.debug" }),
			);
		});

		it("logs info events with console.log", () => {
			const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});

			logToConsole("test", "info", { event: "test.info" }, "test.info");

			expect(consoleSpy).toHaveBeenCalledWith(
				"[test]",
				expect.objectContaining({ event: "test.info" }),
			);
		});

		it("logs warn events with console.warn", () => {
			const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

			logToConsole("test", "warn", { event: "test.warn" }, "test.warn");

			expect(consoleSpy).toHaveBeenCalledWith(
				"[test]",
				expect.objectContaining({ event: "test.warn" }),
			);
		});

		it("logs error events with console.error", () => {
			const consoleSpy = vi
				.spyOn(console, "error")
				.mockImplementation(() => {});

			logToConsole("test", "error", { event: "test.error" }, "test.error");

			expect(consoleSpy).toHaveBeenCalledWith(
				"[test]",
				expect.objectContaining({ event: "test.error" }),
			);
		});

		it("handles logging errors gracefully", () => {
			const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
			const logSpy = vi.spyOn(console, "log").mockImplementation(() => {
				throw new Error("Logging failed");
			});

			// Should not throw
			logToConsole("test", "info", { event: "test.event" }, "test.event");

			expect(errorSpy).toHaveBeenCalledWith(
				"[test] logging failed",
				expect.objectContaining({
					loggingError: "Logging failed",
					originalEvent: "test.event",
				}),
			);

			logSpy.mockRestore();
		});
	});
});
