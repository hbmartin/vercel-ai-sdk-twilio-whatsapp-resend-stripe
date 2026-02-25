import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	after: vi.fn(),
	getWhatsAppWebhookHandler: vi.fn(),
	bindRequestContext: vi.fn(),
	runWithRequestContext: vi.fn(
		async (_ctx: unknown, fn: () => Promise<Response> | Response) => await fn(),
	),
	handleWebhookRequest: vi.fn(),
	runInBackground: vi.fn((fn: () => unknown) => fn()),
}));

vi.mock("next/server", () => ({
	after: mocks.after,
}));

vi.mock("@/app/composition/whatsapp", () => ({
	getWhatsAppWebhookHandler: mocks.getWhatsAppWebhookHandler,
}));

vi.mock("@/modules/kernel/observability", () => ({
	bindRequestContext: mocks.bindRequestContext,
	runWithRequestContext: (
		ctx: unknown,
		fn: () => Promise<Response> | Response,
	): Promise<Response> => mocks.runWithRequestContext(ctx, fn),
}));

describe("/api/whatsapp route HTTP methods", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.resetModules();
		mocks.bindRequestContext.mockReturnValue(mocks.runInBackground);
		mocks.handleWebhookRequest.mockResolvedValue(new Response("ok"));
		mocks.getWhatsAppWebhookHandler.mockReturnValue(mocks.handleWebhookRequest);
	});

	it("keeps POST behavior unchanged", async () => {
		const { POST } = await import("@/app/api/whatsapp/route");
		const request = new Request("https://example.com/api/whatsapp", {
			method: "POST",
		});

		const response = await POST(request);

		expect(response.status).toBe(200);
		expect(mocks.getWhatsAppWebhookHandler).toHaveBeenCalledOnce();
		expect(mocks.handleWebhookRequest).toHaveBeenCalledWith({
			request,
			runInBackground: mocks.runInBackground,
			defer: mocks.after,
		});
	});
});
