import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	getReconcileDeliveryStatusCronEndpoint: vi.fn(),
	reconcileEndpoint: vi.fn(),
}));

vi.mock("@/app/composition/whatsapp", () => ({
	getReconcileDeliveryStatusCronEndpoint:
		mocks.getReconcileDeliveryStatusCronEndpoint,
}));

describe("/api/cron/reconcile-delivery-status route HTTP methods", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.resetModules();
		mocks.reconcileEndpoint.mockResolvedValue(new Response("ok"));
		mocks.getReconcileDeliveryStatusCronEndpoint.mockReturnValue(
			mocks.reconcileEndpoint,
		);
	});

	it("delegates GET to reconcile endpoint", async () => {
		const { GET } = await import(
			"@/app/api/cron/reconcile-delivery-status/route"
		);
		const request = new Request(
			"https://example.com/api/cron/reconcile-delivery-status",
			{ method: "GET" },
		);

		const response = await GET(request);

		expect(response.status).toBe(200);
		expect(mocks.reconcileEndpoint).toHaveBeenCalledWith(request);
	});
});
