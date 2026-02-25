import twilio from "twilio";
import { describe, expect, it, vi } from "vitest";
import type { WhatsAppLogger } from "@/modules/whatsapp/application/ports/whatsapp-logger";
import type { WhatsAppWebhookSignatureValidator } from "@/modules/whatsapp/application/ports/whatsapp-webhook-validator";
import {
	stripFragment,
	validateTwilioWebhookSignature,
} from "@/modules/whatsapp/transport/http/validate-webhook-signature";

/**
 * Generates a valid Twilio signature for a given URL and params.
 * Uses the real Twilio SDK to compute signatures.
 */
function generateTwilioSignature(
	authToken: string,
	url: string,
	params: Record<string, string>,
): string {
	return twilio.getExpectedTwilioSignature(authToken, url, params);
}

/**
 * Creates a real signature validator using the Twilio SDK.
 * This is NOT a mock - it uses the actual Twilio validation logic.
 */
function createRealSignatureValidator(
	authToken: string,
): WhatsAppWebhookSignatureValidator {
	return {
		validateSignature: ({ signature, url, params }) =>
			twilio.validateRequest(authToken, signature, url, params),
	};
}

function createMockLogger(): WhatsAppLogger {
	return {
		log: vi.fn(),
		child: vi.fn().mockReturnThis(),
	} as unknown as WhatsAppLogger;
}

describe("stripFragment", () => {
	it("strips fragment from URL with #rc=5", () => {
		const url = "https://example.com/api/whatsapp#rc=5";
		expect(stripFragment(url)).toBe("https://example.com/api/whatsapp");
	});

	it("strips fragment with any content after #", () => {
		const url = "https://example.com/webhook#section";
		expect(stripFragment(url)).toBe("https://example.com/webhook");
	});

	it("returns URL unchanged when no fragment exists", () => {
		const url = "https://example.com/api/whatsapp";
		expect(stripFragment(url)).toBe("https://example.com/api/whatsapp");
	});

	it("preserves query parameters", () => {
		const url = "https://example.com/api?foo=bar#rc=5";
		expect(stripFragment(url)).toBe("https://example.com/api?foo=bar");
	});

	it("handles URL with only fragment", () => {
		const url = "https://example.com#fragment";
		expect(stripFragment(url)).toBe("https://example.com");
	});

	it("handles empty string", () => {
		expect(stripFragment("")).toBe("");
	});
});

describe("Twilio signature validation with URL fragments", () => {
	const authToken = "test-auth-token-12345";
	const baseUrl = "https://example.com/api/whatsapp";
	const urlWithFragment = `${baseUrl}#rc=5`;
	const params = {
		MessageSid: "SM00000000000000000000000000000123",
		From: "whatsapp:+15551234567",
		To: "whatsapp:+15559876543",
		Body: "Hello",
	};

	describe("demonstrates the regression bug (using real Twilio SDK)", () => {
		it("signature computed against base URL fails validation against URL with fragment", () => {
			// Twilio computes signature using the URL without fragment (since fragments are never transmitted)
			const signatureFromBaseUrl = generateTwilioSignature(
				authToken,
				baseUrl,
				params,
			);

			// If we try to validate against the URL with fragment, it fails
			const isValid = twilio.validateRequest(
				authToken,
				signatureFromBaseUrl,
				urlWithFragment,
				params,
			);

			expect(isValid).toBe(false);
		});

		it("signature computed against base URL validates correctly against base URL", () => {
			const signatureFromBaseUrl = generateTwilioSignature(
				authToken,
				baseUrl,
				params,
			);

			const isValid = twilio.validateRequest(
				authToken,
				signatureFromBaseUrl,
				baseUrl,
				params,
			);

			expect(isValid).toBe(true);
		});

		it("signature computed against URL with fragment only validates against that exact URL", () => {
			// This is what would happen if Twilio actually sent the fragment (which they don't)
			const signatureFromFragmentUrl = generateTwilioSignature(
				authToken,
				urlWithFragment,
				params,
			);

			// Would only validate against the exact same URL
			const isValid = twilio.validateRequest(
				authToken,
				signatureFromFragmentUrl,
				urlWithFragment,
				params,
			);

			expect(isValid).toBe(true);

			// But fails against base URL
			const failsAgainstBase = twilio.validateRequest(
				authToken,
				signatureFromFragmentUrl,
				baseUrl,
				params,
			);

			expect(failsAgainstBase).toBe(false);
		});
	});

	describe("validateTwilioWebhookSignature with fragment stripping", () => {
		it("validates successfully when URL has fragment but signature was computed without fragment", () => {
			// Simulate what Twilio actually does: compute signature against URL without fragment
			const signatureFromBaseUrl = generateTwilioSignature(
				authToken,
				baseUrl,
				params,
			);
			const validator = createRealSignatureValidator(authToken);
			const logger = createMockLogger();

			// Our function receives the configured URL (with fragment) but strips it before validation
			const result = validateTwilioWebhookSignature({
				signature: signatureFromBaseUrl,
				url: urlWithFragment, // configured URL has #rc=5
				params,
				eventPrefix: "inbound",
				direction: "inbound",
				logger,
				signatureValidator: validator,
			});

			expect(result.success).toBe(true);
		});

		it("fails when signature is actually invalid", () => {
			const validator = createRealSignatureValidator(authToken);
			const logger = createMockLogger();

			const result = validateTwilioWebhookSignature({
				signature: "invalid-signature",
				url: urlWithFragment,
				params,
				eventPrefix: "inbound",
				direction: "inbound",
				logger,
				signatureValidator: validator,
			});

			expect(result.success).toBe(false);
			if (!result.success) {
				expect(result.response.status).toBe(403);
				expect(result.response.headers.get("Content-Type")).toBe(
					"text/plain; charset=utf-8",
				);
			}
		});

		it("fails when signature is missing", () => {
			const validator = createRealSignatureValidator(authToken);
			const logger = createMockLogger();

			const result = validateTwilioWebhookSignature({
				signature: null,
				url: urlWithFragment,
				params,
				eventPrefix: "inbound",
				direction: "inbound",
				logger,
				signatureValidator: validator,
			});

			expect(result.success).toBe(false);
			if (!result.success) {
				expect(result.response.status).toBe(403);
				expect(result.response.headers.get("Content-Type")).toBe(
					"text/plain; charset=utf-8",
				);
			}
		});
	});

	describe("real-world scenario simulation", () => {
		it("handles the exact production scenario: Twilio sends request to base URL, config has #rc=5", () => {
			// Production scenario:
			// 1. We configure webhook URL as "https://brandy.vercel.app/api/whatsapp#rc=5"
			// 2. Twilio strips the fragment and sends request to "https://brandy.vercel.app/api/whatsapp"
			// 3. Twilio computes signature using the URL it sends to (without fragment)
			// 4. We need to validate using the URL without fragment

			const productionBaseUrl = "https://brandy.vercel.app/api/whatsapp";
			const productionConfiguredUrl = `${productionBaseUrl}#rc=5`;
			const productionParams = {
				MessageSid: "SM4963231fd823281097d0eeab951bd986",
				From: "whatsapp:+12132157649",
				To: "whatsapp:+15559876543",
				Body: "Test message",
			};

			// Twilio computes signature using the actual request URL (without fragment)
			const twilioSignature = generateTwilioSignature(
				authToken,
				productionBaseUrl,
				productionParams,
			);

			const validator = createRealSignatureValidator(authToken);
			const logger = createMockLogger();

			// We receive the request and use our configured URL (with fragment) for validation
			// The fix ensures we strip the fragment before validation
			const result = validateTwilioWebhookSignature({
				signature: twilioSignature,
				url: productionConfiguredUrl, // Our config has #rc=5
				params: productionParams,
				eventPrefix: "inbound",
				direction: "inbound",
				correlationIds: {
					messageSid: productionParams.MessageSid,
					waId: "12132157649",
				},
				logger,
				signatureValidator: validator,
				requestUrl: productionBaseUrl, // Actual request URL (for logging)
			});

			expect(result.success).toBe(true);
		});

		it("would fail without the fragment stripping fix (demonstrates the bug)", () => {
			const productionBaseUrl = "https://brandy.vercel.app/api/whatsapp";
			const productionConfiguredUrl = `${productionBaseUrl}#rc=5`;
			const productionParams = {
				MessageSid: "SM4963231fd823281097d0eeab951bd986",
				From: "whatsapp:+12132157649",
				To: "whatsapp:+15559876543",
				Body: "Test message",
			};

			// Twilio computes signature using the actual request URL (without fragment)
			const twilioSignature = generateTwilioSignature(
				authToken,
				productionBaseUrl,
				productionParams,
			);

			// Without stripping the fragment, validation would fail
			const isValidWithFragment = twilio.validateRequest(
				authToken,
				twilioSignature,
				productionConfiguredUrl, // URL with #rc=5 - WRONG
				productionParams,
			);

			expect(isValidWithFragment).toBe(false); // This is the bug

			// With stripping the fragment, validation succeeds
			const isValidWithStrippedFragment = twilio.validateRequest(
				authToken,
				twilioSignature,
				stripFragment(productionConfiguredUrl), // URL without fragment - CORRECT
				productionParams,
			);

			expect(isValidWithStrippedFragment).toBe(true); // This is the fix
		});
	});
});

describe("validateTwilioWebhookSignature logging", () => {
	const authToken = "test-auth-token";
	const validator = createRealSignatureValidator(authToken);

	it("logs signature_missing event when signature is null", () => {
		const logger = createMockLogger();

		validateTwilioWebhookSignature({
			signature: null,
			url: "https://example.com/webhook",
			params: {},
			eventPrefix: "inbound",
			direction: "inbound",
			correlationIds: { messageSid: "SM123", waId: "123456" },
			logger,
			signatureValidator: validator,
		});

		expect(logger.log).toHaveBeenCalledWith("warn", {
			event: "whatsapp.inbound.signature_missing",
			direction: "inbound",
			messageSid: "SM123",
			waId: "123456",
			details: undefined,
		});
	});

	it("logs signature_invalid event when validation fails", () => {
		const logger = createMockLogger();

		validateTwilioWebhookSignature({
			signature: "invalid-signature",
			url: "https://example.com/webhook#rc=5",
			params: { Body: "test" },
			eventPrefix: "status",
			direction: "outbound",
			correlationIds: { messageSid: "SM456" },
			logger,
			signatureValidator: validator,
			requestUrl: "https://example.com/webhook",
		});

		expect(logger.log).toHaveBeenCalledWith("warn", {
			event: "whatsapp.status.signature_invalid",
			direction: "outbound",
			messageSid: "SM456",
			waId: undefined,
			details: {
				requestUrl: "https://example.com/webhook",
				webhookUrl: "https://example.com/webhook#rc=5",
			},
		});
	});

	it("logs signature_validated event on success", () => {
		const logger = createMockLogger();
		const url = "https://example.com/webhook";
		const params = { Body: "test" };
		const signature = generateTwilioSignature(authToken, url, params);

		validateTwilioWebhookSignature({
			signature,
			url,
			params,
			eventPrefix: "debugger",
			direction: "inbound",
			correlationIds: { messageSid: "SM789" },
			logger,
			signatureValidator: validator,
		});

		expect(logger.log).toHaveBeenCalledWith("info", {
			event: "whatsapp.debugger.signature_validated",
			direction: "inbound",
			messageSid: "SM789",
			waId: undefined,
		});
	});
});
