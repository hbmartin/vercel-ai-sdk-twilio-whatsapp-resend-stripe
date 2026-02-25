import { describe, expect, it, vi } from "vitest";
import type { ErrorNotifier } from "@/modules/kernel/observability";
import { createObservability } from "@/modules/kernel/observability/factory";

describe("createObservability", () => {
	it("uses injected notifier when logging errors", () => {
		const notify = vi.fn();
		const errorNotifier: ErrorNotifier = { notify };
		const logToConsole = vi.fn();
		const captureToSentry = vi.fn();

		const observability = createObservability({
			errorNotifier,
			nodeEnv: "test",
			vercelEnv: "test",
			logToConsole,
			captureToSentry,
			getRequestContext: () => undefined,
		});

		observability.log("service-a", "error", { event: "service.error" });

		expect(logToConsole).toHaveBeenCalledTimes(1);
		expect(captureToSentry).toHaveBeenCalledTimes(1);
		expect(notify).toHaveBeenCalledWith({
			service: "service-a",
			fields: { event: "service.error" },
			requestId: undefined,
			userId: undefined,
			chatId: undefined,
		});
	});

	it("provides service-scoped logger via createLogger", () => {
		const errorNotifier: ErrorNotifier = { notify: vi.fn() };
		const logToConsole = vi.fn();

		const observability = createObservability({
			errorNotifier,
			nodeEnv: "test",
			vercelEnv: "test",
			logToConsole,
			captureToSentry: vi.fn(),
			getRequestContext: () => undefined,
		});

		const logger = observability.createLogger("service-b");
		logger.info({ event: "service.info" });

		expect(logToConsole).toHaveBeenCalledWith(
			"service-b",
			"info",
			expect.objectContaining({
				service: "service-b",
				event: "service.info",
			}),
			"service.info",
		);
	});
});
