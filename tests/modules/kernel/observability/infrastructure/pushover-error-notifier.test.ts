import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const environmentState = vi.hoisted(() => ({
	isProductionEnvironment: true,
}));

vi.mock("@/modules/kernel/config/environment", () => ({
	get isProductionEnvironment() {
		return environmentState.isProductionEnvironment;
	},
}));

import type { ErrorRateLimiter } from "@/modules/kernel/observability/infrastructure/error-rate-limiter";
import { createPushoverErrorNotifier } from "@/modules/kernel/observability/infrastructure/pushover-error-notifier";
import type { ErrorNotificationContext } from "@/modules/kernel/observability/ports/error-notifier";

describe("createPushoverErrorNotifier", () => {
	let mockRateLimiter: ErrorRateLimiter;
	let rateLimitCheckMock: ReturnType<typeof vi.fn>;
	let fetchMock: ReturnType<typeof vi.fn>;

	beforeEach(() => {
		environmentState.isProductionEnvironment = true;
		rateLimitCheckMock = vi
			.fn()
			.mockReturnValue({ allowed: true, suppressedCount: 0 });
		mockRateLimiter = {
			check: rateLimitCheckMock,
			reset: vi.fn(),
		};
		fetchMock = vi.fn().mockResolvedValue({ ok: true });
		vi.stubGlobal("fetch", fetchMock);
	});

	afterEach(() => {
		vi.clearAllMocks();
		vi.unstubAllGlobals();
	});

	const createContext = (
		overrides: Partial<ErrorNotificationContext> = {},
	): ErrorNotificationContext => ({
		service: "test-service",
		fields: {
			event: "test.error.event",
			error: "Something went wrong",
		},
		requestId: "req-123",
		userId: "user-456",
		chatId: "chat-789",
		...overrides,
	});

	const createNotifier = () =>
		createPushoverErrorNotifier({
			pushoverToken: "test-token",
			pushoverUserKey: "test-user-key",
			rateLimiter: mockRateLimiter,
		});

	describe("notify", () => {
		it("sends notification via Pushover when rate limit allows", async () => {
			const notifier = createNotifier();

			notifier.notify(createContext());

			await new Promise((resolve) => setTimeout(resolve, 0));

			expect(rateLimitCheckMock).toHaveBeenCalledWith(
				"test-service:test.error.event",
			);
			expect(fetchMock).toHaveBeenCalledWith(
				"https://api.pushover.net/1/messages.json",
				expect.objectContaining({
					method: "POST",
					headers: {
						"Content-Type": "application/x-www-form-urlencoded",
					},
				}),
			);

			const callBody = fetchMock.mock.calls[0][1].body;
			expect(callBody).toContain("token=test-token");
			expect(callBody).toContain("user=test-user-key");
			expect(callBody).toContain("title=Error");
		});

		it("does not send notification when rate limited", async () => {
			rateLimitCheckMock.mockReturnValue({
				allowed: false,
				suppressedCount: 5,
			});

			const notifier = createNotifier();

			notifier.notify(createContext());

			await new Promise((resolve) => setTimeout(resolve, 0));

			expect(rateLimitCheckMock).toHaveBeenCalled();
			expect(fetchMock).not.toHaveBeenCalled();
		});

		it("does not send notification in non-production environments", async () => {
			environmentState.isProductionEnvironment = false;
			const notifier = createNotifier();

			notifier.notify(createContext());

			await new Promise((resolve) => setTimeout(resolve, 0));

			expect(fetchMock).not.toHaveBeenCalled();
		});

		it("formats message with all available fields", async () => {
			const notifier = createNotifier();

			notifier.notify(createContext());

			await new Promise((resolve) => setTimeout(resolve, 0));

			const callBody = fetchMock.mock.calls[0][1].body;
			const params = new URLSearchParams(callBody);
			const message = params.get("message") ?? "";
			expect(message).toContain("Event: test.error.event");
			expect(message).toContain("Error: Something went wrong");
			expect(message).toContain("Request: req-123");
			expect(message).toContain("User: user-456");
			expect(message).toContain("Chat: chat-789");
		});

		it("includes suppressed count in message when present", async () => {
			rateLimitCheckMock.mockReturnValue({
				allowed: true,
				suppressedCount: 3,
			});

			const notifier = createNotifier();

			notifier.notify(createContext());

			await new Promise((resolve) => setTimeout(resolve, 0));

			const callBody = fetchMock.mock.calls[0][1].body;
			const params = new URLSearchParams(callBody);
			const message = params.get("message") ?? "";
			expect(message).toContain("(+3 similar in window)");
		});

		it("omits optional fields when not provided", async () => {
			const notifier = createNotifier();

			notifier.notify({
				service: "test-service",
				fields: { event: "test.event" },
			});

			await new Promise((resolve) => setTimeout(resolve, 0));

			const callBody = fetchMock.mock.calls[0][1].body;
			const params = new URLSearchParams(callBody);
			const message = params.get("message") ?? "";
			expect(message).not.toContain("Error:");
			expect(message).not.toContain("Request:");
			expect(message).not.toContain("User:");
			expect(message).not.toContain("Chat:");
		});

		it("uses rate limit key based on service and event", () => {
			const notifier = createNotifier();

			notifier.notify(
				createContext({
					service: "my-service",
					fields: { event: "my.specific.error" },
				}),
			);

			expect(rateLimitCheckMock).toHaveBeenCalledWith(
				"my-service:my.specific.error",
			);
		});

		it("handles fetch errors gracefully", async () => {
			const consoleErrorSpy = vi
				.spyOn(console, "error")
				.mockImplementation(() => {});
			fetchMock.mockRejectedValue(new Error("Network error"));

			const notifier = createNotifier();

			notifier.notify(createContext());

			await new Promise((resolve) => setTimeout(resolve, 0));

			expect(consoleErrorSpy).toHaveBeenCalledWith(
				"[pushover-error-notifier] Failed to send alert:",
				expect.any(Error),
			);

			consoleErrorSpy.mockRestore();
		});

		it("handles non-ok API responses", async () => {
			const consoleErrorSpy = vi
				.spyOn(console, "error")
				.mockImplementation(() => {});
			fetchMock.mockResolvedValue({
				ok: false,
				status: 400,
				text: () => Promise.resolve("Bad request"),
			});

			const notifier = createNotifier();

			notifier.notify(createContext());

			await new Promise((resolve) => setTimeout(resolve, 0));

			expect(consoleErrorSpy).toHaveBeenCalledWith(
				"[pushover-error-notifier] Pushover API error: 400",
				"Bad request",
			);

			consoleErrorSpy.mockRestore();
		});

		it("fires notification asynchronously without blocking", () => {
			const notifier = createNotifier();

			notifier.notify(createContext());

			// fetch should not have been called yet (scheduled on microtask queue)
			expect(fetchMock).not.toHaveBeenCalled();
		});
	});
});
