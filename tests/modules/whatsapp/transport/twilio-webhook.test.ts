import { describe, expect, it } from "vitest";
import { validateTwilioPayload } from "@/modules/whatsapp/transport/http/twilio-webhook";

describe("validateTwilioPayload", () => {
	describe("media URL validation", () => {
		it("accepts valid Twilio media URLs", () => {
			const rawParams = {
				MessageSid: "SM00000000000000000000000000000123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15559876543",
				Body: "Hello",
				NumMedia: "1",
				MediaUrl0:
					"https://api.twilio.com/2010-04-01/Accounts/AC123/Messages/SM00000000000000000000000000000123/Media/ME123",
				MediaContentType0: "image/jpeg",
			};

			const result = validateTwilioPayload(rawParams);

			expect(result.success).toBe(true);
			if (result.success) {
				expect(result.inboundMessage.attachments).toHaveLength(1);
				expect(result.inboundMessage.attachments[0]?.url).toBe(
					"https://api.twilio.com/2010-04-01/Accounts/AC123/Messages/SM00000000000000000000000000000123/Media/ME123",
				);
			}
		});

		it("rejects non-HTTPS media URLs", () => {
			const rawParams = {
				MessageSid: "SM00000000000000000000000000000123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15559876543",
				Body: "Hello",
				NumMedia: "1",
				MediaUrl0:
					"http://api.twilio.com/2010-04-01/Accounts/AC123/Messages/SM00000000000000000000000000000123/Media/ME123",
				MediaContentType0: "image/jpeg",
			};

			const result = validateTwilioPayload(rawParams);

			expect(result.success).toBe(true);
			if (result.success) {
				expect(result.inboundMessage.attachments).toHaveLength(0);
			}
		});

		it("rejects media URLs from non-Twilio domains", () => {
			const rawParams = {
				MessageSid: "SM00000000000000000000000000000123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15559876543",
				Body: "Hello",
				NumMedia: "1",
				MediaUrl0: "https://evil.com/malicious-file",
				MediaContentType0: "image/jpeg",
			};

			const result = validateTwilioPayload(rawParams);

			expect(result.success).toBe(true);
			if (result.success) {
				expect(result.inboundMessage.attachments).toHaveLength(0);
			}
		});

		it("rejects media URLs with SSRF bypass attempts (subdomain)", () => {
			const rawParams = {
				MessageSid: "SM00000000000000000000000000000123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15559876543",
				Body: "Hello",
				NumMedia: "1",
				MediaUrl0: "https://api.twilio.com.evil.com/file",
				MediaContentType0: "image/jpeg",
			};

			const result = validateTwilioPayload(rawParams);

			expect(result.success).toBe(true);
			if (result.success) {
				expect(result.inboundMessage.attachments).toHaveLength(0);
			}
		});

		it("rejects media URLs pointing to internal network", () => {
			const rawParams = {
				MessageSid: "SM00000000000000000000000000000123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15559876543",
				Body: "Hello",
				NumMedia: "3",
				MediaUrl0: "https://localhost/internal",
				MediaContentType0: "text/plain",
				MediaUrl1: "https://127.0.0.1/internal",
				MediaContentType1: "text/plain",
				MediaUrl2: "https://169.254.169.254/latest/meta-data",
				MediaContentType2: "text/plain",
			};

			const result = validateTwilioPayload(rawParams);

			expect(result.success).toBe(true);
			if (result.success) {
				expect(result.inboundMessage.attachments).toHaveLength(0);
			}
		});

		it("rejects malformed URLs", () => {
			const rawParams = {
				MessageSid: "SM00000000000000000000000000000123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15559876543",
				Body: "Hello",
				NumMedia: "2",
				MediaUrl0: "not-a-valid-url",
				MediaContentType0: "image/jpeg",
				MediaUrl1: "javascript:alert(1)",
				MediaContentType1: "text/html",
			};

			const result = validateTwilioPayload(rawParams);

			expect(result.success).toBe(true);
			if (result.success) {
				expect(result.inboundMessage.attachments).toHaveLength(0);
			}
		});

		it("handles mixed valid and invalid media URLs", () => {
			const rawParams = {
				MessageSid: "SM00000000000000000000000000000123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15559876543",
				Body: "Hello",
				NumMedia: "3",
				MediaUrl0: "https://api.twilio.com/valid",
				MediaContentType0: "image/jpeg",
				MediaUrl1: "https://evil.com/malicious",
				MediaContentType1: "image/png",
				MediaUrl2: "https://api.twilio.com/also-valid",
				MediaContentType2: "image/gif",
			};

			const result = validateTwilioPayload(rawParams);

			expect(result.success).toBe(true);
			if (result.success) {
				expect(result.inboundMessage.attachments).toHaveLength(2);
				expect(result.inboundMessage.attachments[0]?.url).toBe(
					"https://api.twilio.com/valid",
				);
				expect(result.inboundMessage.attachments[1]?.url).toBe(
					"https://api.twilio.com/also-valid",
				);
			}
		});

		it("rejects file:// protocol URLs", () => {
			const rawParams = {
				MessageSid: "SM00000000000000000000000000000123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15559876543",
				Body: "Hello",
				NumMedia: "1",
				MediaUrl0: "file:///etc/passwd",
				MediaContentType0: "text/plain",
			};

			const result = validateTwilioPayload(rawParams);

			expect(result.success).toBe(true);
			if (result.success) {
				expect(result.inboundMessage.attachments).toHaveLength(0);
			}
		});

		it("normalizes URL with trailing path", () => {
			const rawParams = {
				MessageSid: "SM00000000000000000000000000000123",
				From: "whatsapp:+15551234567",
				To: "whatsapp:+15559876543",
				Body: "Hello",
				NumMedia: "1",
				MediaUrl0: "https://api.twilio.com/path/to/media?query=param#hash",
				MediaContentType0: "image/jpeg",
			};

			const result = validateTwilioPayload(rawParams);

			expect(result.success).toBe(true);
			if (result.success) {
				expect(result.inboundMessage.attachments).toHaveLength(1);
				expect(result.inboundMessage.attachments[0]?.url).toBe(
					"https://api.twilio.com/path/to/media?query=param#hash",
				);
			}
		});
	});
});
