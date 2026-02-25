import { type Span, SpanStatusCode } from "@opentelemetry/api";
import { describe, expect, it, vi } from "vitest";
import type { WhatsAppLogger } from "@/modules/whatsapp/application/ports/whatsapp-logger";
import type { WhatsAppWebhookSignatureValidator } from "@/modules/whatsapp/application/ports/whatsapp-webhook-validator";
import {
	parseFormData,
	validateWebhookRequest,
} from "@/modules/whatsapp/transport/http/twilio-webhook-utils";

function createMockSpan(): Span {
	return {
		spanContext: vi.fn(),
		setAttribute: vi.fn().mockReturnThis(),
		setAttributes: vi.fn().mockReturnThis(),
		addEvent: vi.fn().mockReturnThis(),
		setStatus: vi.fn().mockReturnThis(),
		updateName: vi.fn().mockReturnThis(),
		end: vi.fn(),
		isRecording: vi.fn().mockReturnValue(true),
		recordException: vi.fn().mockReturnThis(),
	};
}

function createMockLogger(): WhatsAppLogger {
	return {
		log: vi.fn(),
	};
}

describe("twilio-webhook-utils", () => {
	describe("parseFormData", () => {
		it("parses form data with string values", async () => {
			const body = new URLSearchParams({
				key1: "value1",
				key2: "value2",
			}).toString();
			const request = new Request("https://example.com", {
				method: "POST",
				body,
				headers: {
					"Content-Type": "application/x-www-form-urlencoded",
				},
			});

			const result = await parseFormData(request);

			expect(result).toEqual({
				key1: "value1",
				key2: "value2",
			});
		});

		it("returns empty object for empty form data", async () => {
			const request = new Request("https://example.com", {
				method: "POST",
				body: "",
				headers: {
					"Content-Type": "application/x-www-form-urlencoded",
				},
			});

			const result = await parseFormData(request);

			expect(result).toEqual({});
		});

		it("handles URL-encoded values", async () => {
			const body = new URLSearchParams({
				message: "Hello, World!",
				phone: "+1234567890",
			}).toString();
			const request = new Request("https://example.com", {
				method: "POST",
				body,
				headers: {
					"Content-Type": "application/x-www-form-urlencoded",
				},
			});

			const result = await parseFormData(request);

			expect(result).toEqual({
				message: "Hello, World!",
				phone: "+1234567890",
			});
		});

		it("handles special characters in values", async () => {
			const body = new URLSearchParams({
				json: '{"key":"value"}',
				url: "https://example.com?foo=bar&baz=qux",
			}).toString();
			const request = new Request("https://example.com", {
				method: "POST",
				body,
				headers: {
					"Content-Type": "application/x-www-form-urlencoded",
				},
			});

			const result = await parseFormData(request);

			expect(result).toEqual({
				json: '{"key":"value"}',
				url: "https://example.com?foo=bar&baz=qux",
			});
		});

		it("handles empty string values", async () => {
			const body = new URLSearchParams({
				emptyField: "",
				normalField: "value",
			}).toString();
			const request = new Request("https://example.com", {
				method: "POST",
				body,
				headers: {
					"Content-Type": "application/x-www-form-urlencoded",
				},
			});

			const result = await parseFormData(request);

			expect(result).toEqual({
				emptyField: "",
				normalField: "value",
			});
		});
	});

	describe("validateWebhookRequest", () => {
		it("returns 403 for missing signature without parsing request body", async () => {
			const request = new Request("https://example.com/webhook", {
				method: "POST",
				body: "not=form-data",
				headers: {
					"Content-Type": "text/plain",
				},
			});
			const formDataSpy = vi.spyOn(request, "formData");
			const logger = createMockLogger();
			const signatureValidator: WhatsAppWebhookSignatureValidator = {
				validateSignature: vi.fn().mockReturnValue(true),
			};
			const span = createMockSpan();

			const result = await validateWebhookRequest({
				request,
				requestUrl: "https://example.com/webhook",
				eventPrefix: "inbound",
				logger,
				signatureValidator,
				span,
			});

			expect(result.success).toBe(false);
			if (!result.success) {
				expect(result.response.status).toBe(403);
				expect(result.response.headers.get("Content-Type")).toBe(
					"text/plain; charset=utf-8",
				);
			}
			expect(formDataSpy).not.toHaveBeenCalled();
			expect(signatureValidator.validateSignature).not.toHaveBeenCalled();
			expect(span.setStatus).toHaveBeenCalledWith({
				code: SpanStatusCode.ERROR,
				message: "Missing Twilio signature",
			});
		});

		it("returns 500 for config errors without parsing request body", async () => {
			const request = new Request("https://example.com/webhook", {
				method: "POST",
				body: new URLSearchParams({ MessageSid: "SM123" }).toString(),
				headers: {
					"Content-Type": "application/x-www-form-urlencoded",
					"x-twilio-signature": "valid-signature",
				},
			});
			const formDataSpy = vi.spyOn(request, "formData");
			const logger = createMockLogger();
			const signatureValidator: WhatsAppWebhookSignatureValidator = {
				assertConfigured: vi.fn(() => {
					throw new Error("Missing TWILIO_AUTH_TOKEN");
				}),
				validateSignature: vi.fn().mockReturnValue(true),
			};
			const span = createMockSpan();

			const result = await validateWebhookRequest({
				request,
				requestUrl: "https://example.com/webhook",
				eventPrefix: "status",
				logger,
				signatureValidator,
				span,
			});

			expect(result.success).toBe(false);
			if (!result.success) {
				expect(result.response.status).toBe(500);
				expect(result.response.headers.get("Content-Type")).toBe(
					"text/plain; charset=utf-8",
				);
				expect(await result.response.text()).toBe("Server misconfigured");
			}
			expect(formDataSpy).not.toHaveBeenCalled();
			expect(signatureValidator.validateSignature).not.toHaveBeenCalled();
			expect(logger.log).toHaveBeenCalledWith(
				"error",
				expect.objectContaining({
					event: "whatsapp.status.config_error",
					direction: "internal",
				}),
			);
			expect(span.setStatus).toHaveBeenCalledWith({
				code: SpanStatusCode.ERROR,
				message: "Webhook configuration error",
			});
		});
	});
});
