import { beforeEach, describe, expect, it, vi } from "vitest";
import { createStatusCallbackHandler } from "@/modules/whatsapp/infrastructure/twilio/status-callback-handler";
import {
	createLoggerStub,
	createSignatureValidatorStub,
	createValidStatusBody,
} from "@/tests/support/whatsapp-test-doubles";

const updateDeliveryStatusMock = vi.fn();

const createTestHandler = (overrides?: {
	validateSignature?: ReturnType<typeof vi.fn>;
	logger?: ReturnType<typeof createLoggerStub>;
}) => {
	const signatureValidator = createSignatureValidatorStub();
	if (overrides?.validateSignature) {
		signatureValidator.validateSignature = overrides.validateSignature;
	}

	return createStatusCallbackHandler({
		signatureValidator,
		logger: overrides?.logger ?? createLoggerStub(),
		updateDeliveryStatus: updateDeliveryStatusMock,
	});
};

describe("WhatsApp status callback handler", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		updateDeliveryStatusMock.mockResolvedValue({ previousStatus: null });
	});

	it("returns 200 for valid delivered status callback", async () => {
		const handler = createTestHandler();
		const body = createValidStatusBody();
		const requestUrl = "https://example.com/api/whatsapp/status";

		const request = new Request(requestUrl, {
			method: "POST",
			body,
			headers: {
				"Content-Type": "application/x-www-form-urlencoded",
				"x-twilio-signature": "abc123",
			},
		});

		const result = await handler({ request, requestUrl });

		expect(result).not.toBeInstanceOf(Response);
		if (!(result instanceof Response)) {
			expect(result.success).toBe(true);
			expect(result.status).toBe("delivered");
		}
	});

	it("returns 200 for valid failed status callback with error code", async () => {
		const handler = createTestHandler();
		const body = createValidStatusBody({
			MessageStatus: "failed",
			ErrorCode: "63016",
			ErrorMessage: "Outside of allowed window",
			ChannelStatusMessage:
				"Failed to send freeform message because you are outside the allowed window.",
		});
		const requestUrl = "https://example.com/api/whatsapp/status";

		const request = new Request(requestUrl, {
			method: "POST",
			body,
			headers: {
				"Content-Type": "application/x-www-form-urlencoded",
				"x-twilio-signature": "abc123",
			},
		});

		const result = await handler({ request, requestUrl });

		expect(result).not.toBeInstanceOf(Response);
		if (!(result instanceof Response)) {
			expect(result.success).toBe(true);
			expect(result.status).toBe("failed");
			expect(result.isFailure).toBe(true);
		}
	});

	it("returns 200 for undelivered status", async () => {
		const handler = createTestHandler();
		const body = createValidStatusBody({
			MessageStatus: "undelivered",
			ErrorCode: "30007",
		});
		const requestUrl = "https://example.com/api/whatsapp/status";

		const request = new Request(requestUrl, {
			method: "POST",
			body,
			headers: {
				"Content-Type": "application/x-www-form-urlencoded",
				"x-twilio-signature": "abc123",
			},
		});

		const result = await handler({ request, requestUrl });

		expect(result).not.toBeInstanceOf(Response);
		if (!(result instanceof Response)) {
			expect(result.success).toBe(true);
			expect(result.status).toBe("undelivered");
		}
	});

	it("returns 200 for read receipt status", async () => {
		const handler = createTestHandler();
		const body = createValidStatusBody({
			MessageStatus: "read",
			EventType: "READ",
		});
		const requestUrl = "https://example.com/api/whatsapp/status";

		const request = new Request(requestUrl, {
			method: "POST",
			body,
			headers: {
				"Content-Type": "application/x-www-form-urlencoded",
				"x-twilio-signature": "abc123",
			},
		});

		const result = await handler({ request, requestUrl });

		expect(result).not.toBeInstanceOf(Response);
		if (!(result instanceof Response)) {
			expect(result.success).toBe(true);
			expect(result.status).toBe("read");
		}
	});

	it("returns 403 for invalid signature", async () => {
		const validateSignatureMock = vi.fn().mockReturnValue(false);
		const handler = createTestHandler({
			validateSignature: validateSignatureMock,
		});
		const body = createValidStatusBody();
		const requestUrl = "https://example.com/api/whatsapp/status";

		const request = new Request(requestUrl, {
			method: "POST",
			body,
			headers: {
				"Content-Type": "application/x-www-form-urlencoded",
				"x-twilio-signature": "invalid",
			},
		});

		const result = await handler({ request, requestUrl });

		expect(result).toBeInstanceOf(Response);
		if (result instanceof Response) {
			expect(result.status).toBe(403);
			expect(await result.text()).toBe("Forbidden");
		}
	});

	it("returns 400 for missing MessageSid", async () => {
		const handler = createTestHandler();
		const body = new URLSearchParams({
			MessageStatus: "delivered",
			AccountSid: "AC123",
			From: "whatsapp:+15551234567",
			To: "whatsapp:+15557654321",
		}).toString();
		const requestUrl = "https://example.com/api/whatsapp/status";

		const request = new Request(requestUrl, {
			method: "POST",
			body,
			headers: {
				"Content-Type": "application/x-www-form-urlencoded",
				"x-twilio-signature": "abc123",
			},
		});

		const result = await handler({ request, requestUrl });

		expect(result).toBeInstanceOf(Response);
		if (result instanceof Response) {
			expect(result.status).toBe(400);
			expect(await result.text()).toBe("Invalid payload");
		}
	});

	it("returns 400 for missing MessageStatus", async () => {
		const handler = createTestHandler();
		const body = new URLSearchParams({
			MessageSid: "SM00000000000000000000000000000123",
			AccountSid: "AC123",
			From: "whatsapp:+15551234567",
			To: "whatsapp:+15557654321",
		}).toString();
		const requestUrl = "https://example.com/api/whatsapp/status";

		const request = new Request(requestUrl, {
			method: "POST",
			body,
			headers: {
				"Content-Type": "application/x-www-form-urlencoded",
				"x-twilio-signature": "abc123",
			},
		});

		const result = await handler({ request, requestUrl });

		expect(result).toBeInstanceOf(Response);
		if (result instanceof Response) {
			expect(result.status).toBe(400);
			expect(await result.text()).toBe("Invalid payload");
		}
	});

	it("validates signature using request URL", async () => {
		const validateSignatureMock = vi.fn().mockReturnValue(true);
		const handler = createTestHandler({
			validateSignature: validateSignatureMock,
		});
		const body = createValidStatusBody();
		const requestUrl = "https://example.com/api/whatsapp/status";

		const request = new Request(requestUrl, {
			method: "POST",
			body,
			headers: {
				"Content-Type": "application/x-www-form-urlencoded",
				"x-twilio-signature": "signature123",
			},
		});

		await handler({ request, requestUrl });

		expect(validateSignatureMock).toHaveBeenCalledWith({
			signature: "signature123",
			url: requestUrl,
			params: expect.objectContaining({
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "delivered",
			}),
		});
	});

	it("handles sent status as progress", async () => {
		const handler = createTestHandler();
		const body = createValidStatusBody({
			MessageStatus: "sent",
		});
		const requestUrl = "https://example.com/api/whatsapp/status";

		const request = new Request(requestUrl, {
			method: "POST",
			body,
			headers: {
				"Content-Type": "application/x-www-form-urlencoded",
				"x-twilio-signature": "abc123",
			},
		});

		const result = await handler({ request, requestUrl });

		expect(result).not.toBeInstanceOf(Response);
		if (!(result instanceof Response)) {
			expect(result.success).toBe(true);
			expect(result.status).toBe("sent");
		}
	});

	it("handles queued status", async () => {
		const handler = createTestHandler();
		const body = createValidStatusBody({
			MessageStatus: "queued",
		});
		const requestUrl = "https://example.com/api/whatsapp/status";

		const request = new Request(requestUrl, {
			method: "POST",
			body,
			headers: {
				"Content-Type": "application/x-www-form-urlencoded",
				"x-twilio-signature": "abc123",
			},
		});

		const result = await handler({ request, requestUrl });

		expect(result).not.toBeInstanceOf(Response);
		if (!(result instanceof Response)) {
			expect(result.success).toBe(true);
			expect(result.status).toBe("queued");
		}
	});

	it("returns 403 for missing signature header", async () => {
		const validateSignatureMock = vi.fn();
		const handler = createTestHandler({
			validateSignature: validateSignatureMock,
		});
		const body = createValidStatusBody();
		const requestUrl = "https://example.com/api/whatsapp/status";

		const request = new Request(requestUrl, {
			method: "POST",
			body,
			headers: {
				"Content-Type": "application/x-www-form-urlencoded",
			},
		});

		const result = await handler({ request, requestUrl });

		expect(result).toBeInstanceOf(Response);
		if (result instanceof Response) {
			expect(result.status).toBe(403);
			expect(await result.text()).toBe("Forbidden");
		}
		expect(validateSignatureMock).not.toHaveBeenCalled();
	});

	it("returns 400 for malformed body (empty form data)", async () => {
		const handler = createTestHandler();
		const requestUrl = "https://example.com/api/whatsapp/status";

		const request = new Request(requestUrl, {
			method: "POST",
			body: "",
			headers: {
				"Content-Type": "application/x-www-form-urlencoded",
				"x-twilio-signature": "abc123",
			},
		});

		const result = await handler({ request, requestUrl });

		expect(result).toBeInstanceOf(Response);
		if (result instanceof Response) {
			expect(result.status).toBe(400);
			expect(await result.text()).toBe("Invalid payload");
		}
	});
});
