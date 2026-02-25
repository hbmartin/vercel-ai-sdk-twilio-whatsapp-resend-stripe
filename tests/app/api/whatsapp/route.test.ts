import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConfigurationError } from "@/modules/kernel/domain/errors";
import { asWebhookLogId } from "@/modules/webhooks";
import { createWhatsAppWebhookHandler } from "@/modules/whatsapp/transport/http/whatsapp-webhook-handler";
import {
	createClockStub,
	createLoggerStub,
	createSignatureValidatorStub,
	createTwilioConfigStub,
	createValidWebhookBody,
} from "@/tests/support/whatsapp-test-doubles";

const createPendingWebhookLogMock = vi.fn();
const handleWhatsAppWebhookMock = vi.fn();
const saveWebhookLogMock = vi.fn();

const createTestHandler = (overrides?: {
	validateSignature?: ReturnType<typeof vi.fn>;
	getTwilioConfig?: () => ReturnType<typeof createTwilioConfigStub>;
	logger?: ReturnType<typeof createLoggerStub>;
}) => {
	const signatureValidator = createSignatureValidatorStub();
	if (overrides?.validateSignature) {
		signatureValidator.validateSignature = overrides.validateSignature;
	}

	return createWhatsAppWebhookHandler({
		createUseCases: () => ({
			createPendingWebhookLog: createPendingWebhookLogMock,
			handleWhatsAppWebhook: handleWhatsAppWebhookMock,
			saveWebhookLog: saveWebhookLogMock,
			updateDeliveryStatus: vi.fn(),
		}),
		signatureValidator,
		logger: overrides?.logger ?? createLoggerStub(),
		getTwilioConfig:
			overrides?.getTwilioConfig ??
			(() =>
				createTwilioConfigStub({
					whatsappWebhookUrl: "https://configured.example.com/api/whatsapp",
				})),
		clock: createClockStub(),
	});
};

describe("WhatsApp webhook handler", () => {
	beforeEach(() => {
		vi.clearAllMocks();

		createPendingWebhookLogMock.mockResolvedValue({
			outcome: "duplicate",
		});
	});

	it("validates signature against the configured webhook URL (not request URL)", async () => {
		const validateSignatureMock = vi.fn().mockReturnValue(true);
		const handler = createTestHandler({
			validateSignature: validateSignatureMock,
		});

		const requestUrl = "https://actual.example.com/api/whatsapp";
		const configuredUrl = "https://configured.example.com/api/whatsapp";
		const body = createValidWebhookBody();

		const request = new Request(requestUrl, {
			method: "POST",
			body,
			headers: {
				"Content-Type": "application/x-www-form-urlencoded",
				"x-twilio-signature": "abc123",
			},
		});

		const response = await handler({
			request,
			runInBackground: (fn) => fn(),
			defer: (fn) => fn(),
		});

		expect(validateSignatureMock).toHaveBeenCalledWith({
			signature: "abc123",
			url: configuredUrl,
			params: expect.objectContaining({
				MessageSid: "SM00000000000000000000000000000123",
				From: "+15551234567",
				To: "+15557654321",
			}),
		});
		expect(response.status).toBe(200);
	});

	it("returns 400 for missing payload", async () => {
		const handler = createTestHandler();

		const request = new Request("https://example.com/api/whatsapp", {
			method: "POST",
			body: "",
			headers: {
				"Content-Type": "application/x-www-form-urlencoded",
				"x-twilio-signature": "abc123",
			},
		});

		const response = await handler({
			request,
			runInBackground: (fn) => fn(),
			defer: (fn) => fn(),
		});

		expect(response.status).toBe(400);
		expect(await response.text()).toBe("Missing payload");
	});

	it("returns 400 for invalid payload schema", async () => {
		const handler = createTestHandler();

		const body = new URLSearchParams({
			InvalidField: "value",
		}).toString();

		const request = new Request("https://example.com/api/whatsapp", {
			method: "POST",
			body,
			headers: {
				"Content-Type": "application/x-www-form-urlencoded",
				"x-twilio-signature": "abc123",
			},
		});

		const response = await handler({
			request,
			runInBackground: (fn) => fn(),
			defer: (fn) => fn(),
		});

		expect(response.status).toBe(400);
		expect(await response.text()).toBe("Invalid payload");
	});

	it("returns 500 when getTwilioConfig throws", async () => {
		const handler = createTestHandler({
			getTwilioConfig: () => {
				throw new ConfigurationError("Missing TWILIO_AUTH_TOKEN");
			},
		});
		const body = createValidWebhookBody();

		const request = new Request("https://example.com/api/whatsapp", {
			method: "POST",
			body,
			headers: {
				"Content-Type": "application/x-www-form-urlencoded",
				"x-twilio-signature": "abc123",
			},
		});
		const textSpy = vi.spyOn(request, "text");

		const response = await handler({
			request,
			runInBackground: (fn) => fn(),
			defer: (fn) => fn(),
		});

		expect(response.status).toBe(500);
		expect(await response.text()).toBe("Server misconfigured");
		expect(textSpy).not.toHaveBeenCalled();
	});

	it("returns 500 when config throws non-Error", async () => {
		const handler = createTestHandler({
			getTwilioConfig: () => {
				throw "string error";
			},
		});
		const body = createValidWebhookBody();

		const request = new Request("https://example.com/api/whatsapp", {
			method: "POST",
			body,
			headers: {
				"Content-Type": "application/x-www-form-urlencoded",
				"x-twilio-signature": "abc123",
			},
		});

		const response = await handler({
			request,
			runInBackground: (fn) => fn(),
			defer: (fn) => fn(),
		});

		expect(response.status).toBe(500);
		expect(await response.text()).toBe("Server misconfigured");
	});

	it("returns 403 for missing signature header", async () => {
		const handler = createTestHandler();
		const body = createValidWebhookBody();

		const request = new Request("https://example.com/api/whatsapp", {
			method: "POST",
			body,
			headers: {
				"Content-Type": "application/x-www-form-urlencoded",
			},
		});
		const textSpy = vi.spyOn(request, "text");

		const response = await handler({
			request,
			runInBackground: (fn) => fn(),
			defer: (fn) => fn(),
		});

		expect(response.status).toBe(403);
		expect(await response.text()).toBe("Forbidden");
		expect(textSpy).not.toHaveBeenCalled();
	});

	it("returns 403 for invalid signature", async () => {
		const validateSignatureMock = vi.fn().mockReturnValue(false);
		const handler = createTestHandler({
			validateSignature: validateSignatureMock,
		});
		const body = createValidWebhookBody();

		const request = new Request("https://example.com/api/whatsapp", {
			method: "POST",
			body,
			headers: {
				"Content-Type": "application/x-www-form-urlencoded",
				"x-twilio-signature": "abc123",
			},
		});

		const response = await handler({
			request,
			runInBackground: (fn) => fn(),
			defer: (fn) => fn(),
		});

		expect(response.status).toBe(403);
		expect(await response.text()).toBe("Forbidden");
	});

	it("queues processing when pending log is created", async () => {
		createPendingWebhookLogMock.mockResolvedValue({
			outcome: "created",
			id: asWebhookLogId("log-1"),
		});

		const handler = createTestHandler();
		const body = createValidWebhookBody();

		const request = new Request("https://example.com/api/whatsapp", {
			method: "POST",
			body,
			headers: {
				"Content-Type": "application/x-www-form-urlencoded",
				"x-twilio-signature": "abc123",
			},
		});

		const response = await handler({
			request,
			runInBackground: (fn) => fn(),
			defer: (fn) => fn(),
		});

		expect(response.status).toBe(200);
		expect(handleWhatsAppWebhookMock).toHaveBeenCalled();
	});
});
