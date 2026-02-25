import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	createMembershipRepositories: vi.fn(),
	getMembershipUseCasesIfConfigured: vi.fn(),
	getStripeGateway: vi.fn(),
	getNotificationGateway: vi.fn(),
	createStripeWebhookHandler: vi.fn(),
	bindRequestContext: vi.fn(),
	runWithRequestContext: vi.fn(
		async (_ctx: unknown, fn: () => Promise<Response>) => await fn(),
	),
	after: vi.fn(),
	handleWebhookRequest: vi.fn(),
	runInBackground: vi.fn((fn: () => unknown) => fn()),
}));

vi.mock("next/server", () => ({
	after: mocks.after,
}));

vi.mock("@/app/composition/memberships", () => ({
	createMembershipRepositories: mocks.createMembershipRepositories,
	getMembershipUseCasesIfConfigured: mocks.getMembershipUseCasesIfConfigured,
	getStripeGateway: mocks.getStripeGateway,
}));

vi.mock("@/app/composition/notifications", () => ({
	getNotificationGateway: mocks.getNotificationGateway,
}));

vi.mock("@/modules/kernel/observability", () => ({
	bindRequestContext: mocks.bindRequestContext,
	runWithRequestContext: (
		ctx: unknown,
		fn: () => Promise<Response>,
	): Promise<Response> => mocks.runWithRequestContext(ctx, fn),
}));

vi.mock("@/modules/memberships/transport/http/stripe-webhook-handler", () => ({
	createStripeWebhookHandler: mocks.createStripeWebhookHandler,
}));

describe("POST /api/webhooks/stripe", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.resetModules();
		mocks.getMembershipUseCasesIfConfigured.mockReturnValue({});
		mocks.getStripeGateway.mockReturnValue({});
		mocks.createMembershipRepositories.mockReturnValue({
			stripeEventRepository: {},
		});
		mocks.getNotificationGateway.mockReturnValue({});
		mocks.bindRequestContext.mockReturnValue(mocks.runInBackground);
		mocks.createStripeWebhookHandler.mockReturnValue(
			mocks.handleWebhookRequest,
		);
		mocks.handleWebhookRequest.mockResolvedValue(new Response("OK"));
	});

	it("returns 400 for missing stripe signature before reading body", async () => {
		const { POST } = await import("@/app/api/webhooks/stripe/route");
		const request = new Request("https://example.com/api/webhooks/stripe", {
			method: "POST",
			body: '{"id":"evt_123"}',
			headers: {
				"Content-Type": "application/json",
			},
		});
		const textSpy = vi.spyOn(request, "text");

		const response = await POST(request);

		expect(response.status).toBe(400);
		expect(await response.text()).toBe("Invalid signature");
		expect(textSpy).not.toHaveBeenCalled();
		expect(mocks.createStripeWebhookHandler).not.toHaveBeenCalled();
		expect(mocks.handleWebhookRequest).not.toHaveBeenCalled();
	});

	it("reads body and forwards request when signature header is present", async () => {
		const { POST } = await import("@/app/api/webhooks/stripe/route");
		const rawBody = '{"id":"evt_123"}';
		const request = new Request("https://example.com/api/webhooks/stripe", {
			method: "POST",
			body: rawBody,
			headers: {
				"Content-Type": "application/json",
				"stripe-signature": "v1,signature",
			},
		});
		const textSpy = vi.spyOn(request, "text");

		await POST(request);

		expect(textSpy).toHaveBeenCalledOnce();
		expect(mocks.createStripeWebhookHandler).toHaveBeenCalledOnce();
		expect(mocks.handleWebhookRequest).toHaveBeenCalledWith({
			rawBody,
			signature: "v1,signature",
			runInBackground: mocks.runInBackground,
			defer: mocks.after,
		});
	});
});
