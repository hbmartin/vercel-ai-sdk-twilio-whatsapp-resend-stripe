import { describe, expect, it, vi } from "vitest";
import { createProcessFollowUpsCronEndpoint } from "@/modules/introductions/transport/http/process-follow-ups-cron-endpoint";
import type { Logger } from "@/modules/kernel/observability";
import type { CronAuthResult } from "@/modules/kernel/transport";

const createMockLogger = (): Logger => ({
	debug: vi.fn(),
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
});

describe("createProcessFollowUpsCronEndpoint", () => {
	it("returns the auth response when authorization fails", async () => {
		const logger = createMockLogger();
		const authorizeCronRequest = vi.fn(
			(): CronAuthResult => ({
				authorized: false,
				response: new Response("Unauthorized", { status: 401 }),
			}),
		);
		const processFollowUps = vi.fn();
		const endpoint = createProcessFollowUpsCronEndpoint({
			authorizeCronRequest,
			processFollowUps,
			logger,
		});
		const request = new Request("https://example.com/cron");

		const response = await endpoint(request);

		expect(response.status).toBe(401);
		expect(processFollowUps).not.toHaveBeenCalled();
		expect(authorizeCronRequest).toHaveBeenCalledWith({ request, logger });
	});

	it("returns a success response when processing completes", async () => {
		const logger = createMockLogger();
		const authorizeCronRequest = vi.fn(
			(): CronAuthResult => ({ authorized: true }),
		);
		const processFollowUps = vi.fn().mockResolvedValue({
			processedCount: 3,
			expiredWhatsAppCount: 1,
		});
		const endpoint = createProcessFollowUpsCronEndpoint({
			authorizeCronRequest,
			processFollowUps,
			logger,
		});
		const request = new Request("https://example.com/cron");

		const response = await endpoint(request);

		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toBe(
			"application/json; charset=utf-8",
		);
		expect(await response.json()).toEqual({
			processedCount: 3,
			expiredWhatsAppCount: 1,
		});
	});

	it("logs failures and returns a 500 response", async () => {
		const logger = createMockLogger();
		const authorizeCronRequest = vi.fn(
			(): CronAuthResult => ({ authorized: true }),
		);
		const processFollowUps = vi.fn().mockRejectedValue(new Error("Boom"));
		const endpoint = createProcessFollowUpsCronEndpoint({
			authorizeCronRequest,
			processFollowUps,
			logger,
		});
		const request = new Request("https://example.com/cron");

		const response = await endpoint(request);

		expect(response.status).toBe(500);
		expect(response.headers.get("Content-Type")).toBe(
			"application/json; charset=utf-8",
		);
		expect(await response.json()).toEqual({ error: "Boom" });
		expect(logger.error).toHaveBeenCalledWith({
			event: "cron.consent_follow_ups_failed",
			error: "Boom",
		});
	});

	it("handles non-Error exceptions and returns 500", async () => {
		const logger = createMockLogger();
		const authorizeCronRequest = vi.fn(
			(): CronAuthResult => ({ authorized: true }),
		);
		const processFollowUps = vi.fn().mockRejectedValue("string error");
		const endpoint = createProcessFollowUpsCronEndpoint({
			authorizeCronRequest,
			processFollowUps,
			logger,
		});
		const request = new Request("https://example.com/cron");

		const response = await endpoint(request);

		expect(response.status).toBe(500);
		expect(await response.json()).toEqual({ error: "string error" });
		expect(logger.error).toHaveBeenCalledWith({
			event: "cron.consent_follow_ups_failed",
			error: "string error",
		});
	});
});
