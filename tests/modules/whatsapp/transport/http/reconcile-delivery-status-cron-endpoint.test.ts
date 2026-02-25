import { describe, expect, it, vi } from "vitest";
import type { Logger } from "@/modules/kernel/observability";
import type {
	CronAuthParams,
	CronAuthResult,
} from "@/modules/kernel/transport";
import { createReconcileDeliveryStatusCronEndpoint } from "@/modules/whatsapp/transport/http/reconcile-delivery-status-cron-endpoint";

const createMockLogger = (): Logger => ({
	debug: vi.fn(),
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
});

describe("createReconcileDeliveryStatusCronEndpoint", () => {
	it("returns the auth response when authorization fails", async () => {
		const logger = createMockLogger();
		const authorizeCronRequest = vi.fn(
			(): CronAuthResult => ({
				authorized: false,
				response: new Response("Unauthorized", { status: 401 }),
			}),
		);
		const reconcileDeliveryStatus = vi.fn();
		const endpoint = createReconcileDeliveryStatusCronEndpoint({
			authorizeCronRequest,
			reconcileDeliveryStatus,
			logger,
		});
		const request = new Request("https://example.com/cron");

		const response = await endpoint(request);

		expect(response.status).toBe(401);
		expect(reconcileDeliveryStatus).not.toHaveBeenCalled();
		expect(authorizeCronRequest).toHaveBeenCalledWith({ request, logger });
	});

	it("returns a success response when reconciliation completes", async () => {
		const logger = createMockLogger();
		const authorizeCronRequest = vi.fn(
			(): CronAuthResult => ({ authorized: true }),
		);
		const reconcileDeliveryStatus = vi.fn().mockResolvedValue({
			total: 2,
			reconciled: 1,
			conflicts: 0,
			errors: 1,
		});
		const endpoint = createReconcileDeliveryStatusCronEndpoint({
			authorizeCronRequest,
			reconcileDeliveryStatus,
			logger,
		});
		const request = new Request("https://example.com/cron");

		const response = await endpoint(request);

		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toBe(
			"application/json; charset=utf-8",
		);
		expect(await response.json()).toEqual({
			total: 2,
			reconciled: 1,
			conflicts: 0,
			errors: 1,
		});
	});

	it("logs failures and returns a 500 response", async () => {
		const logger = createMockLogger();
		const authorizeCronRequest = vi.fn(
			(): CronAuthResult => ({ authorized: true }),
		);
		const reconcileDeliveryStatus = vi
			.fn()
			.mockRejectedValue(new Error("Boom"));
		const endpoint = createReconcileDeliveryStatusCronEndpoint({
			authorizeCronRequest,
			reconcileDeliveryStatus,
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
			event: "cron.reconcile_delivery_status_failed",
			error: "Boom",
		});
	});

	it("passes the request to the authorizer", async () => {
		const logger = createMockLogger();
		const authorizeCronRequest = vi.fn(
			(params: CronAuthParams): CronAuthResult => ({
				authorized: params.request.url === "https://example.com/cron",
			}),
		);
		const reconcileDeliveryStatus = vi.fn().mockResolvedValue({
			total: 0,
			reconciled: 0,
			conflicts: 0,
			errors: 0,
		});
		const endpoint = createReconcileDeliveryStatusCronEndpoint({
			authorizeCronRequest,
			reconcileDeliveryStatus,
			logger,
		});
		const request = new Request("https://example.com/cron");

		const response = await endpoint(request);

		expect(response.status).toBe(200);
		expect(authorizeCronRequest).toHaveBeenCalledWith({ request, logger });
	});

	it("handles non-Error exceptions and returns 500", async () => {
		const logger = createMockLogger();
		const authorizeCronRequest = vi.fn(
			(): CronAuthResult => ({ authorized: true }),
		);
		const reconcileDeliveryStatus = vi.fn().mockRejectedValue("string error");
		const endpoint = createReconcileDeliveryStatusCronEndpoint({
			authorizeCronRequest,
			reconcileDeliveryStatus,
			logger,
		});
		const request = new Request("https://example.com/cron");

		const response = await endpoint(request);

		expect(response.status).toBe(500);
		expect(await response.json()).toEqual({ error: "Unknown error" });
		expect(logger.error).toHaveBeenCalledWith({
			event: "cron.reconcile_delivery_status_failed",
			error: "string error",
		});
	});
});
