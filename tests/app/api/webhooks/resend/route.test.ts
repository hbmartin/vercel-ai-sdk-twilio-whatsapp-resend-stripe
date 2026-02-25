import { beforeEach, describe, expect, it, vi } from "vitest";

const handleResendWebhookMock = vi.fn();
const getResendWebhookSecretMock = vi.fn();
const getResendWebhookHandlerMock = vi.fn(() => handleResendWebhookMock);
const runWithRequestContextMock = vi.fn(
	async (_ctx: unknown, fn: () => Promise<Response>) => await fn(),
);

vi.mock("@/app/composition/email", () => ({
	getResendWebhookHandler: (...args: unknown[]) =>
		getResendWebhookHandlerMock(...args),
}));

vi.mock("@/modules/email/config", () => ({
	getResendWebhookSecret: () => getResendWebhookSecretMock(),
}));

vi.mock("@/modules/kernel/observability", () => ({
	runWithRequestContext: (ctx: unknown, fn: () => Promise<Response>) =>
		runWithRequestContextMock(ctx, fn),
}));

describe("POST /api/webhooks/resend", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		getResendWebhookSecretMock.mockReturnValue("whsec_test");
	});

	it("passes raw request body to resend webhook handler", async () => {
		handleResendWebhookMock.mockResolvedValueOnce(new Response("OK"));
		const { POST } = await import("@/app/api/webhooks/resend/route");
		const rawBody = '{\n  "type": "email.sent"\n}';
		const request = new Request("https://example.com/api/webhooks/resend", {
			method: "POST",
			body: rawBody,
			headers: {
				"Content-Type": "application/json",
				"svix-id": "msg_123",
				"svix-timestamp": "1739145600",
				"svix-signature": "v1,test",
			},
		});

		const response = await POST(request);

		expect(response.status).toBe(200);
		expect(getResendWebhookHandlerMock).toHaveBeenCalledOnce();
		expect(handleResendWebhookMock).toHaveBeenCalledWith({
			rawBody,
			headers: expect.any(Headers),
		});
		const [{ headers }] = handleResendWebhookMock.mock.calls[0] ?? [];
		expect(headers.get("svix-id")).toBe("msg_123");
	});

	it("returns handler response as-is", async () => {
		handleResendWebhookMock.mockResolvedValueOnce(
			new Response("Service Unavailable", { status: 503 }),
		);
		const { POST } = await import("@/app/api/webhooks/resend/route");
		const request = new Request("https://example.com/api/webhooks/resend", {
			method: "POST",
			body: "{}",
			headers: {
				"Content-Type": "application/json",
				"svix-id": "msg_123",
				"svix-timestamp": "1739145600",
				"svix-signature": "v1,test",
			},
		});

		const response = await POST(request);

		expect(response.status).toBe(503);
		expect(await response.text()).toBe("Service Unavailable");
		expect(handleResendWebhookMock).toHaveBeenCalledOnce();
		expect(getResendWebhookHandlerMock).toHaveBeenCalledOnce();
		expect(runWithRequestContextMock).toHaveBeenCalledWith(
			expect.objectContaining({
				service: "resend_webhook",
			}),
			expect.any(Function),
		);
	});

	it("returns 401 and does not read body when Svix headers are missing", async () => {
		const { POST } = await import("@/app/api/webhooks/resend/route");
		const request = new Request("https://example.com/api/webhooks/resend", {
			method: "POST",
			body: "{not-json}",
			headers: {
				"Content-Type": "application/json",
				"svix-id": "msg_123",
			},
		});
		const textSpy = vi.spyOn(request, "text");

		const response = await POST(request);

		expect(response.status).toBe(401);
		expect(await response.text()).toBe("Invalid signature");
		expect(textSpy).not.toHaveBeenCalled();
		expect(handleResendWebhookMock).not.toHaveBeenCalled();
	});

	it("returns 503 and does not read body when webhook secret is missing", async () => {
		getResendWebhookSecretMock.mockReturnValue(undefined);
		const { POST } = await import("@/app/api/webhooks/resend/route");
		const request = new Request("https://example.com/api/webhooks/resend", {
			method: "POST",
			body: "{}",
			headers: {
				"Content-Type": "application/json",
				"svix-id": "msg_123",
				"svix-timestamp": "1739145600",
				"svix-signature": "v1,test",
			},
		});
		const textSpy = vi.spyOn(request, "text");

		const response = await POST(request);

		expect(response.status).toBe(503);
		expect(await response.text()).toBe("Webhook misconfigured");
		expect(textSpy).not.toHaveBeenCalled();
		expect(getResendWebhookHandlerMock).not.toHaveBeenCalled();
		expect(handleResendWebhookMock).not.toHaveBeenCalled();
	});
});
