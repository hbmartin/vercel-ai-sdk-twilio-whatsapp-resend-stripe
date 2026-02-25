import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PushoverConfig } from "@/modules/notifications/config";
import { createNotificationGatewayPushover } from "@/modules/notifications/infrastructure/pushover/notification-gateway-pushover";

const mockConfig: PushoverConfig = {
	token: "test-token",
	user: "test-user",
};

describe("notification-gateway-pushover", () => {
	beforeEach(() => {
		vi.stubGlobal("fetch", vi.fn());
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	describe("sendAdminAlert", () => {
		it("sends notification to Pushover API with correct body", async () => {
			vi.mocked(fetch).mockResolvedValueOnce({
				ok: true,
				text: () => Promise.resolve("{}"),
			} as Response);

			const gateway = createNotificationGatewayPushover(mockConfig);
			await gateway.sendAdminAlert({
				title: "Test Alert",
				message: "This is a test message",
			});

			expect(fetch).toHaveBeenCalledWith(
				"https://api.pushover.net/1/messages.json",
				expect.objectContaining({
					method: "POST",
					headers: {
						"Content-Type": "application/x-www-form-urlencoded",
					},
					signal: expect.any(AbortSignal),
				}),
			);

			const callArgs = vi.mocked(fetch).mock.calls[0];
			const body = callArgs[1]?.body?.toString();
			expect(body).toContain("token=test-token");
			expect(body).toContain("user=test-user");
			expect(body).toContain("title=Test+Alert");
			expect(body).toContain("message=This+is+a+test+message");
		});

		it("handles successful API response", async () => {
			vi.mocked(fetch).mockResolvedValueOnce({
				ok: true,
				text: () => Promise.resolve('{"status":1}'),
			} as Response);

			const gateway = createNotificationGatewayPushover(mockConfig);

			await expect(
				gateway.sendAdminAlert({
					title: "Test",
					message: "Test message",
				}),
			).resolves.toBeUndefined();
		});

		it("handles non-ok API response gracefully", async () => {
			vi.mocked(fetch).mockResolvedValueOnce({
				ok: false,
				status: 400,
				text: () => Promise.resolve("Bad request"),
			} as Response);

			const gateway = createNotificationGatewayPushover(mockConfig);

			await expect(
				gateway.sendAdminAlert({
					title: "Test",
					message: "Test message",
				}),
			).resolves.toBeUndefined();
		});

		it("handles network errors gracefully", async () => {
			vi.mocked(fetch).mockRejectedValueOnce(new Error("Network error"));

			const gateway = createNotificationGatewayPushover(mockConfig);

			await expect(
				gateway.sendAdminAlert({
					title: "Test",
					message: "Test message",
				}),
			).resolves.toBeUndefined();
		});

		it("handles timeout by aborting request after 10 seconds", async () => {
			const abortError = new Error("AbortError");
			abortError.name = "AbortError";

			vi.mocked(fetch).mockImplementationOnce(
				(_url, options) =>
					new Promise((_resolve, reject) => {
						options?.signal?.addEventListener("abort", () => {
							reject(abortError);
						});
					}),
			);

			const gateway = createNotificationGatewayPushover(mockConfig);
			const alertPromise = gateway.sendAdminAlert({
				title: "Test",
				message: "Test message",
			});

			vi.advanceTimersByTime(10_000);

			await expect(alertPromise).resolves.toBeUndefined();
		});

		it("clears timeout after successful request", async () => {
			vi.mocked(fetch).mockResolvedValueOnce({
				ok: true,
				text: () => Promise.resolve("{}"),
			} as Response);

			const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout");

			const gateway = createNotificationGatewayPushover(mockConfig);
			await gateway.sendAdminAlert({
				title: "Test",
				message: "Test message",
			});

			expect(clearTimeoutSpy).toHaveBeenCalled();
			clearTimeoutSpy.mockRestore();
		});

		it("clears timeout after failed request", async () => {
			vi.mocked(fetch).mockRejectedValueOnce(new Error("Network error"));

			const clearTimeoutSpy = vi.spyOn(globalThis, "clearTimeout");

			const gateway = createNotificationGatewayPushover(mockConfig);
			await gateway.sendAdminAlert({
				title: "Test",
				message: "Test message",
			});

			expect(clearTimeoutSpy).toHaveBeenCalled();
			clearTimeoutSpy.mockRestore();
		});
	});
});
