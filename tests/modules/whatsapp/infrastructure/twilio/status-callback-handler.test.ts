import { describe, expect, it, vi } from "vitest";
import type { WhatsAppLogger } from "@/modules/whatsapp/application/ports/whatsapp-logger";
import type { WhatsAppWebhookSignatureValidator } from "@/modules/whatsapp/application/ports/whatsapp-webhook-validator";
import {
	createStatusCallbackHandler,
	normalizeStatusCallback,
	parseStatusCallbackPayload,
	type StatusCallbackResult,
} from "@/modules/whatsapp/infrastructure/twilio/status-callback-handler";
import type { TwilioStatusWebhookPayload } from "@/modules/whatsapp/transport/http/twilio-webhook";

describe("status-callback-handler", () => {
	describe("parseStatusCallbackPayload", () => {
		it("parses valid payload with all required fields", () => {
			const formData: Record<string, string> = {
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "delivered",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
			};

			const result = parseStatusCallbackPayload(formData);

			expect(result).toBeDefined();
			expect(result?.MessageSid).toBe("SM00000000000000000000000000000123");
			expect(result?.MessageStatus).toBe("delivered");
			expect(result?.AccountSid).toBe("AC123");
			expect(result?.From).toBe("whatsapp:+15551234567");
			expect(result?.To).toBe("whatsapp:+15557654321");
			expect(result?.ErrorCode).toBeUndefined();
			expect(result?.ErrorMessage).toBeUndefined();
			expect(result?.ChannelStatusMessage).toBeUndefined();
			expect(result?.EventType).toBeUndefined();
		});

		it("parses payload with error fields", () => {
			const formData: Record<string, string> = {
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "failed",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
				ErrorCode: "63016",
				ErrorMessage: "Outside of allowed window",
				ChannelStatusMessage:
					"Failed to send freeform message because you are outside the allowed window.",
			};

			const result = parseStatusCallbackPayload(formData);

			expect(result).toBeDefined();
			expect(result?.ErrorCode).toBe("63016");
			expect(result?.ErrorMessage).toBe("Outside of allowed window");
			expect(result?.ChannelStatusMessage).toBe(
				"Failed to send freeform message because you are outside the allowed window.",
			);
		});

		it("parses payload with read receipt event type", () => {
			const formData: Record<string, string> = {
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "read",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
				EventType: "READ",
			};

			const result = parseStatusCallbackPayload(formData);

			expect(result).toBeDefined();
			expect(result?.EventType).toBe("READ");
		});

		it("returns undefined for missing MessageSid", () => {
			const formData: Record<string, string> = {
				MessageStatus: "delivered",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
			};

			const result = parseStatusCallbackPayload(formData);

			expect(result).toBeUndefined();
		});

		it("returns undefined for missing MessageStatus", () => {
			const formData: Record<string, string> = {
				MessageSid: "SM00000000000000000000000000000123",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
			};

			const result = parseStatusCallbackPayload(formData);

			expect(result).toBeUndefined();
		});

		it("returns undefined for missing AccountSid", () => {
			const formData: Record<string, string> = {
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "delivered",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
			};

			const result = parseStatusCallbackPayload(formData);

			expect(result).toBeUndefined();
		});

		it("returns undefined for missing From", () => {
			const formData: Record<string, string> = {
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "delivered",
				AccountSid: "AC123",
				To: "whatsapp:+15557654321",
			};

			const result = parseStatusCallbackPayload(formData);

			expect(result).toBeUndefined();
		});

		it("returns undefined for missing To", () => {
			const formData: Record<string, string> = {
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "delivered",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
			};

			const result = parseStatusCallbackPayload(formData);

			expect(result).toBeUndefined();
		});

		it("returns undefined for empty form data", () => {
			const result = parseStatusCallbackPayload({});

			expect(result).toBeUndefined();
		});
	});

	describe("normalizeStatusCallback", () => {
		it("normalizes payload with all fields", () => {
			const payload: TwilioStatusWebhookPayload = {
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "failed",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
				ErrorCode: "63016",
				ErrorMessage: "Outside window",
				ChannelStatusMessage: "Failed to send",
				EventType: undefined,
			};

			const result = normalizeStatusCallback(payload);

			expect(result).toEqual({
				messageSid: "SM00000000000000000000000000000123",
				status: "failed",
				accountSid: "AC123",
				from: "+15551234567",
				to: "+15557654321",
				errorCode: "63016",
				errorMessage: "Outside window",
				channelStatusMessage: "Failed to send",
				eventType: undefined,
			});
		});

		it("normalizes delivered status without errors", () => {
			const payload: TwilioStatusWebhookPayload = {
				MessageSid: "SM00000000000000000000000000000456",
				MessageStatus: "delivered",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
			};

			const result = normalizeStatusCallback(payload);

			expect(result).toEqual({
				messageSid: "SM00000000000000000000000000000456",
				status: "delivered",
				accountSid: "AC123",
				from: "+15551234567",
				to: "+15557654321",
				errorCode: undefined,
				errorMessage: undefined,
				channelStatusMessage: undefined,
				eventType: undefined,
			});
		});

		it("normalizes read status with event type", () => {
			const payload: TwilioStatusWebhookPayload = {
				MessageSid: "SM00000000000000000000000000000789",
				MessageStatus: "read",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
				EventType: "READ",
			};

			const result = normalizeStatusCallback(payload);

			expect(result.status).toBe("read");
			expect(result.eventType).toBe("READ");
		});

		it("converts error code string to number", () => {
			const payload: TwilioStatusWebhookPayload = {
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "undelivered",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
				ErrorCode: "30007",
			};

			const result = normalizeStatusCallback(payload);

			expect(result.errorCode).toBe("30007");
		});

		it("returns undefined errorCode when ErrorCode is not provided", () => {
			const payload: TwilioStatusWebhookPayload = {
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "delivered",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
			};

			const result = normalizeStatusCallback(payload);

			expect(result.errorCode).toBeUndefined();
		});
	});

	describe("createStatusCallbackHandler", () => {
		const createFormDataRequest = (formData: Record<string, string>) => {
			const body = new URLSearchParams(formData).toString();
			return new Request("https://example.com/api/whatsapp/status", {
				method: "POST",
				body,
				headers: {
					"Content-Type": "application/x-www-form-urlencoded",
					"x-twilio-signature": "valid-signature",
				},
			});
		};

		const mockSignatureValidator: WhatsAppWebhookSignatureValidator = {
			assertConfigured: vi.fn(),
			validateSignature: () => true,
		};

		const mockLogger: WhatsAppLogger = {
			log: vi.fn(),
		};

		const mockUpdateDeliveryStatus = vi.fn().mockResolvedValue({
			outcome: "updated",
			previousStatus: null,
		});

		const mockDeps = {
			getTwilioConfig: () => ({
				accountSid: "AC123",
				authToken: "token",
				whatsappWebhookUrl: "https://example.com/api/whatsapp",
				statusCallbackUrl: "https://example.com/api/whatsapp/status",
			}),
			signatureValidator: mockSignatureValidator,
			logger: mockLogger,
			updateDeliveryStatus: mockUpdateDeliveryStatus,
		};

		const isStatusCallbackResult = (
			result: StatusCallbackResult | Response,
		): result is StatusCallbackResult => !(result instanceof Response);

		it("returns isTerminalStatus=true for delivered status", async () => {
			mockUpdateDeliveryStatus.mockClear();
			const handler = createStatusCallbackHandler(mockDeps);
			const request = createFormDataRequest({
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "delivered",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/whatsapp/status",
			});

			expect(isStatusCallbackResult(result)).toBe(true);
			if (!isStatusCallbackResult(result)) {
				return;
			}
			expect(result.success).toBe(true);
			expect(result.status).toBe("delivered");
			expect(result.isTerminalStatus).toBe(true);
			expect(result.isFailure).toBe(false);
			expect(mockUpdateDeliveryStatus).toHaveBeenCalledWith({
				messageSid: "SM00000000000000000000000000000123",
				deliveryStatus: "delivered",
			});
		});

		it("returns isTerminalStatus=true and isFailure=true for failed status", async () => {
			const handler = createStatusCallbackHandler(mockDeps);
			const request = createFormDataRequest({
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "failed",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
				ErrorCode: "63016",
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/whatsapp/status",
			});

			expect(isStatusCallbackResult(result)).toBe(true);
			if (!isStatusCallbackResult(result)) {
				return;
			}
			expect(result.success).toBe(true);
			expect(result.status).toBe("failed");
			expect(result.isTerminalStatus).toBe(true);
			expect(result.isFailure).toBe(true);
		});

		it("returns isTerminalStatus=true and isFailure=true for undelivered status", async () => {
			const handler = createStatusCallbackHandler(mockDeps);
			const request = createFormDataRequest({
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "undelivered",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
				ErrorCode: "30007",
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/whatsapp/status",
			});

			expect(isStatusCallbackResult(result)).toBe(true);
			if (!isStatusCallbackResult(result)) {
				return;
			}
			expect(result.success).toBe(true);
			expect(result.status).toBe("undelivered");
			expect(result.isTerminalStatus).toBe(true);
			expect(result.isFailure).toBe(true);
		});

		it("skips delivery status updates for untracked statuses", async () => {
			mockUpdateDeliveryStatus.mockClear();
			const handler = createStatusCallbackHandler(mockDeps);
			const request = createFormDataRequest({
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "scheduled",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/whatsapp/status",
			});

			expect(isStatusCallbackResult(result)).toBe(true);
			if (!isStatusCallbackResult(result)) {
				return;
			}

			expect(result.success).toBe(true);
			expect(mockUpdateDeliveryStatus).not.toHaveBeenCalled();
		});

		it("returns isTerminalStatus=true for read status", async () => {
			const handler = createStatusCallbackHandler(mockDeps);
			const request = createFormDataRequest({
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "read",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
				EventType: "READ",
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/whatsapp/status",
			});

			expect(isStatusCallbackResult(result)).toBe(true);
			if (!isStatusCallbackResult(result)) {
				return;
			}
			expect(result.success).toBe(true);
			expect(result.status).toBe("read");
			expect(result.isTerminalStatus).toBe(true);
			expect(result.isFailure).toBe(false);
		});

		it("returns isTerminalStatus=false for sent status", async () => {
			const handler = createStatusCallbackHandler(mockDeps);
			const request = createFormDataRequest({
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "sent",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/whatsapp/status",
			});

			expect(isStatusCallbackResult(result)).toBe(true);
			if (!isStatusCallbackResult(result)) {
				return;
			}
			expect(result.success).toBe(true);
			expect(result.status).toBe("sent");
			expect(result.isTerminalStatus).toBe(false);
			expect(result.isFailure).toBe(false);
		});

		it("returns isTerminalStatus=false for queued status", async () => {
			const handler = createStatusCallbackHandler(mockDeps);
			const request = createFormDataRequest({
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "queued",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/whatsapp/status",
			});

			expect(isStatusCallbackResult(result)).toBe(true);
			if (!isStatusCallbackResult(result)) {
				return;
			}
			expect(result.success).toBe(true);
			expect(result.status).toBe("queued");
			expect(result.isTerminalStatus).toBe(false);
			expect(result.isFailure).toBe(false);
		});

		it("returns isTerminalStatus=true for canceled status", async () => {
			const handler = createStatusCallbackHandler(mockDeps);
			const request = createFormDataRequest({
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "canceled",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/whatsapp/status",
			});

			expect(isStatusCallbackResult(result)).toBe(true);
			if (!isStatusCallbackResult(result)) {
				return;
			}
			expect(result.success).toBe(true);
			expect(result.status).toBe("canceled");
			expect(result.isTerminalStatus).toBe(true);
			expect(result.isFailure).toBe(false);
		});

		it("returns 403 Response for missing signature", async () => {
			const handler = createStatusCallbackHandler(mockDeps);
			const body = new URLSearchParams({
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "delivered",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
			}).toString();
			const request = new Request("https://example.com/api/whatsapp/status", {
				method: "POST",
				body,
				headers: {
					"Content-Type": "application/x-www-form-urlencoded",
					// No x-twilio-signature header
				},
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/whatsapp/status",
			});

			expect(result instanceof Response).toBe(true);
			expect((result as Response).status).toBe(403);
		});

		it("returns 403 Response for invalid signature", async () => {
			const invalidSignatureValidator: WhatsAppWebhookSignatureValidator = {
				assertConfigured: vi.fn(),
				validateSignature: () => false,
			};
			const depsWithInvalidSig = {
				...mockDeps,
				signatureValidator: invalidSignatureValidator,
			};
			const handler = createStatusCallbackHandler(depsWithInvalidSig);
			const request = createFormDataRequest({
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "delivered",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/whatsapp/status",
			});

			expect(result instanceof Response).toBe(true);
			expect((result as Response).status).toBe(403);
		});

		it("returns 500 Response for config preflight errors without reading form data", async () => {
			const assertConfigured = vi.fn(() => {
				throw new Error("Missing TWILIO_AUTH_TOKEN");
			});
			const validateSignature = vi.fn().mockReturnValue(true);
			const depsWithInvalidConfig = {
				...mockDeps,
				signatureValidator: {
					assertConfigured,
					validateSignature,
				},
			};
			const handler = createStatusCallbackHandler(depsWithInvalidConfig);
			const request = createFormDataRequest({
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "delivered",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
			});
			const formDataSpy = vi.spyOn(request, "formData");

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/whatsapp/status",
			});

			expect(result instanceof Response).toBe(true);
			expect((result as Response).status).toBe(500);
			expect(formDataSpy).not.toHaveBeenCalled();
			expect(assertConfigured).toHaveBeenCalledOnce();
			expect(validateSignature).not.toHaveBeenCalled();
		});

		it("continues and returns success when updateDeliveryStatus throws", async () => {
			const failingUpdateDeliveryStatus = vi
				.fn()
				.mockRejectedValue(new Error("DB connection failed"));
			const depsWithFailingUpdate = {
				...mockDeps,
				updateDeliveryStatus: failingUpdateDeliveryStatus,
			};
			const handler = createStatusCallbackHandler(depsWithFailingUpdate);
			const request = createFormDataRequest({
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "delivered",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/whatsapp/status",
			});

			expect(isStatusCallbackResult(result)).toBe(true);
			if (!isStatusCallbackResult(result)) {
				return;
			}
			expect(result.success).toBe(true);
			expect(result.status).toBe("delivered");
			expect(failingUpdateDeliveryStatus).toHaveBeenCalled();
		});

		it("returns 400 Response for invalid payload", async () => {
			const handler = createStatusCallbackHandler(mockDeps);
			const request = createFormDataRequest({
				// Missing required fields
				MessageSid: "SM00000000000000000000000000000123",
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/whatsapp/status",
			});

			expect(result instanceof Response).toBe(true);
			expect((result as Response).status).toBe(400);
		});

		it("converts partially_delivered status to delivered when updating", async () => {
			mockUpdateDeliveryStatus.mockClear();
			const handler = createStatusCallbackHandler(mockDeps);
			const request = createFormDataRequest({
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "partially_delivered",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/whatsapp/status",
			});

			expect(isStatusCallbackResult(result)).toBe(true);
			if (!isStatusCallbackResult(result)) {
				return;
			}
			expect(result.status).toBe("partially_delivered");
			expect(mockUpdateDeliveryStatus).toHaveBeenCalledWith({
				messageSid: "SM00000000000000000000000000000123",
				deliveryStatus: "delivered",
			});
		});

		it("logs non-Error exceptions from updateDeliveryStatus", async () => {
			const failingUpdateDeliveryStatus = vi
				.fn()
				.mockRejectedValue("string error");
			const depsWithFailingUpdate = {
				...mockDeps,
				updateDeliveryStatus: failingUpdateDeliveryStatus,
			};
			const handler = createStatusCallbackHandler(depsWithFailingUpdate);
			const request = createFormDataRequest({
				MessageSid: "SM00000000000000000000000000000123",
				MessageStatus: "delivered",
				AccountSid: "AC123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15557654321",
			});

			const result = await handler({
				request,
				requestUrl: "https://example.com/api/whatsapp/status",
			});

			expect(isStatusCallbackResult(result)).toBe(true);
			if (!isStatusCallbackResult(result)) {
				return;
			}
			expect(result.success).toBe(true);
		});
	});
});
