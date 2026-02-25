import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetcher, fetchWithErrorHandlers } from "@/components/shared/browser";
import { ChatSDKError } from "@/modules/kernel/domain/errors";

describe("lib/http/fetch", () => {
	describe("fetcher", () => {
		beforeEach(() => {
			vi.stubGlobal("fetch", vi.fn());
		});

		afterEach(() => {
			vi.unstubAllGlobals();
		});

		it("returns JSON on successful response", async () => {
			const mockData = { message: "success" };
			vi.mocked(fetch).mockResolvedValueOnce({
				ok: true,
				json: () => Promise.resolve(mockData),
			} as Response);

			const result = await fetcher("/api/test");
			expect(result).toEqual(mockData);
		});

		it("throws ChatSDKError on error response", async () => {
			vi.mocked(fetch).mockResolvedValueOnce({
				ok: false,
				status: 400,
				text: () => Promise.resolve("Invalid input"),
			} as Response);

			await expect(fetcher("/api/test")).rejects.toThrow(ChatSDKError);
		});
	});

	describe("fetchWithErrorHandlers", () => {
		beforeEach(() => {
			vi.stubGlobal("fetch", vi.fn());
		});

		afterEach(() => {
			vi.unstubAllGlobals();
		});

		it("returns response on success", async () => {
			const mockResponse = {
				ok: true,
				json: () => Promise.resolve({ data: "test" }),
			} as Response;
			vi.mocked(fetch).mockResolvedValueOnce(mockResponse);

			const result = await fetchWithErrorHandlers("/api/test");
			expect(result).toBe(mockResponse);
		});

		describe("maps HTTP status codes to error types", () => {
			const statusCodeTests = [
				{ status: 400, expectedType: "bad_request" },
				{ status: 401, expectedType: "unauthorized" },
				{ status: 403, expectedType: "forbidden" },
				{ status: 404, expectedType: "not_found" },
				{ status: 429, expectedType: "rate_limit" },
				{ status: 503, expectedType: "fetch_error" },
				{ status: 500, expectedType: "server_error" },
				{ status: 502, expectedType: "fetch_error" },
			];

			for (const { status, expectedType } of statusCodeTests) {
				it(`maps ${status} to ${expectedType}`, async () => {
					vi.mocked(fetch).mockResolvedValueOnce({
						ok: false,
						status,
						text: () => Promise.resolve("Error message"),
					} as Response);

					const promise = fetchWithErrorHandlers("/api/test");
					await expect(promise).rejects.toBeInstanceOf(ChatSDKError);
					await expect(promise).rejects.toMatchObject({
						type: expectedType,
						surface: "api",
					});
				});
			}
		});

		it("uses custom surface when specified", async () => {
			vi.mocked(fetch).mockResolvedValueOnce({
				ok: false,
				status: 401,
				text: () => Promise.resolve("Unauthorized"),
			} as Response);

			const promise = fetchWithErrorHandlers("/api/test", { surface: "chat" });
			await expect(promise).rejects.toBeInstanceOf(ChatSDKError);
			await expect(promise).rejects.toMatchObject({
				type: "unauthorized",
				surface: "chat",
			});
		});

		it("includes response body as cause", async () => {
			const errorBody = "Detailed error message from server";
			vi.mocked(fetch).mockResolvedValueOnce({
				ok: false,
				status: 400,
				text: () => Promise.resolve(errorBody),
			} as Response);

			const promise = fetchWithErrorHandlers("/api/test");
			await expect(promise).rejects.toBeInstanceOf(ChatSDKError);
			await expect(promise).rejects.toMatchObject({
				cause: errorBody,
			});
		});

		it("throws offline error with api surface by default when navigator is offline", async () => {
			vi.stubGlobal("navigator", { onLine: false });
			vi.mocked(fetch).mockRejectedValueOnce(new Error("Network error"));

			const promise = fetchWithErrorHandlers("/api/test");
			await expect(promise).rejects.toBeInstanceOf(ChatSDKError);
			await expect(promise).rejects.toMatchObject({
				type: "offline",
				surface: "api",
			});
		});

		it("throws offline error with custom surface when specified", async () => {
			vi.stubGlobal("navigator", { onLine: false });
			vi.mocked(fetch).mockRejectedValueOnce(new Error("Network error"));

			const promise = fetchWithErrorHandlers("/api/test", { surface: "chat" });
			await expect(promise).rejects.toBeInstanceOf(ChatSDKError);
			await expect(promise).rejects.toMatchObject({
				type: "offline",
				surface: "chat",
			});
		});

		it("rethrows original error when navigator is online", async () => {
			vi.stubGlobal("navigator", { onLine: true });
			const originalError = new Error("Some error");
			vi.mocked(fetch).mockRejectedValueOnce(originalError);

			await expect(fetchWithErrorHandlers("/api/test")).rejects.toThrow(
				originalError,
			);
		});
	});
});
