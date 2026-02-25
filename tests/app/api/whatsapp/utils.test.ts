import { describe, expect, it } from "vitest";
import { ValidationError } from "@/modules/kernel/domain/errors";
import { toE164PhoneNumber, toWhatsAppNumber } from "@/modules/whatsapp";
import {
	parseRawParams,
	validateTwilioPayload,
} from "@/modules/whatsapp/transport/http/twilio-webhook";

describe("toE164PhoneNumber", () => {
	describe("valid numbers", () => {
		it("returns number without whatsapp: prefix", () => {
			expect(toE164PhoneNumber("+14155551234")).toBe("+14155551234");
		});

		it("strips whatsapp: prefix (lowercase)", () => {
			expect(toE164PhoneNumber("whatsapp:+14155551234")).toBe("+14155551234");
		});

		it("strips whatsapp: prefix (uppercase)", () => {
			expect(toE164PhoneNumber("WHATSAPP:+14155551234")).toBe("+14155551234");
		});

		it("strips whatsapp: prefix (mixed case)", () => {
			expect(toE164PhoneNumber("WhatsApp:+14155551234")).toBe("+14155551234");
		});

		it("handles leading/trailing whitespace", () => {
			expect(toE164PhoneNumber("  +14155551234  ")).toBe("+14155551234");
			expect(toE164PhoneNumber("  whatsapp:+14155551234  ")).toBe(
				"+14155551234",
			);
		});

		it("accepts various E.164 formats", () => {
			expect(toE164PhoneNumber("+1234567890")).toBe("+1234567890");
			expect(toE164PhoneNumber("+447911123456")).toBe("+447911123456");
			expect(toE164PhoneNumber("+861381234567")).toBe("+861381234567");
		});
	});

	describe("invalid numbers", () => {
		it("throws ValidationError for empty string", () => {
			expect(() => toE164PhoneNumber("")).toThrow(ValidationError);
			expect(() => toE164PhoneNumber("")).toThrow("empty or whitespace");
		});

		it("throws ValidationError for whitespace only", () => {
			expect(() => toE164PhoneNumber("   ")).toThrow(ValidationError);
			expect(() => toE164PhoneNumber("\t\n")).toThrow(ValidationError);
		});

		it("throws Error for missing plus sign", () => {
			expect(() => toE164PhoneNumber("14155551234")).toThrow(
				"not in E.164 format",
			);
		});

		it("throws Error for number starting with +0", () => {
			expect(() => toE164PhoneNumber("+04155551234")).toThrow(
				"not in E.164 format",
			);
		});

		it("throws Error for too short number", () => {
			expect(() => toE164PhoneNumber("+1")).toThrow("not in E.164 format");
		});

		it("throws Error for too long number", () => {
			expect(() => toE164PhoneNumber("+1234567890123456")).toThrow(
				"not in E.164 format",
			);
		});

		it("throws Error for non-numeric characters", () => {
			expect(() => toE164PhoneNumber("+1415-555-1234")).toThrow(
				"not in E.164 format",
			);
			expect(() => toE164PhoneNumber("+1 415 555 1234")).toThrow(
				"not in E.164 format",
			);
			expect(() => toE164PhoneNumber("+1(415)5551234")).toThrow(
				"not in E.164 format",
			);
		});

		it("throws Error for invalid format with prefix", () => {
			expect(() => toE164PhoneNumber("whatsapp:invalid")).toThrow(
				"not in E.164 format",
			);
		});
	});
});

describe("toWhatsAppNumber", () => {
	describe("valid numbers", () => {
		it("adds whatsapp: prefix to E.164 number", () => {
			expect(toWhatsAppNumber("+14155551234")).toBe("whatsapp:+14155551234");
		});

		it("preserves existing whatsapp: prefix (lowercase)", () => {
			expect(toWhatsAppNumber("whatsapp:+14155551234")).toBe(
				"whatsapp:+14155551234",
			);
		});

		it("normalizes existing whatsapp: prefix (uppercase to lowercase)", () => {
			expect(toWhatsAppNumber("WHATSAPP:+14155551234")).toBe(
				"whatsapp:+14155551234",
			);
		});

		it("normalizes existing whatsapp: prefix (mixed case)", () => {
			expect(toWhatsAppNumber("WhatsApp:+14155551234")).toBe(
				"whatsapp:+14155551234",
			);
		});

		it("handles leading/trailing whitespace", () => {
			expect(toWhatsAppNumber("  +14155551234  ")).toBe(
				"whatsapp:+14155551234",
			);
			expect(toWhatsAppNumber("  whatsapp:+14155551234  ")).toBe(
				"whatsapp:+14155551234",
			);
		});

		it("formats various E.164 numbers", () => {
			expect(toWhatsAppNumber("+1234567890")).toBe("whatsapp:+1234567890");
			expect(toWhatsAppNumber("+447911123456")).toBe("whatsapp:+447911123456");
			expect(toWhatsAppNumber("+861381234567")).toBe("whatsapp:+861381234567");
		});
	});

	describe("invalid numbers", () => {
		it("throws ValidationError for empty string", () => {
			expect(() => toWhatsAppNumber("")).toThrow(ValidationError);
			expect(() => toWhatsAppNumber("")).toThrow("empty or whitespace");
		});

		it("throws ValidationError for whitespace only", () => {
			expect(() => toWhatsAppNumber("   ")).toThrow(ValidationError);
		});

		it("throws Error for missing plus sign", () => {
			expect(() => toWhatsAppNumber("14155551234")).toThrow(
				"not in E.164 format",
			);
		});

		it("throws Error for invalid E.164", () => {
			expect(() => toWhatsAppNumber("+0123456789")).toThrow(
				"not in E.164 format",
			);
			expect(() => toWhatsAppNumber("+1")).toThrow("not in E.164 format");
		});

		it("throws Error for invalid format with prefix", () => {
			expect(() => toWhatsAppNumber("whatsapp:invalid")).toThrow(
				"not in E.164 format",
			);
		});
	});
});

describe("parseRawParams and validateTwilioPayload", () => {
	const basePayload = {
		MessageSid: "SM00000000000000000000000000000123",
		From: "whatsapp:+14155551234",
		To: "whatsapp:+14155559999",
		Body: "Hello",
		NumMedia: "0",
	};

	const buildBody = (overrides: Record<string, string> = {}) =>
		new URLSearchParams({ ...basePayload, ...overrides }).toString();

	it("maps attachments and normalizes numbers", () => {
		const body = buildBody({
			NumMedia: "2",
			MediaUrl0: "https://api.twilio.com/media/1",
			MediaContentType0: "image/jpeg",
			MediaUrl1: "https://api.twilio.com/media/2",
			MediaContentType1: "image/png",
		});
		const rawParams = parseRawParams(body);
		const result = validateTwilioPayload(rawParams);

		expect(result.success).toBe(true);
		if (!result.success) {
			return;
		}

		expect(result.inboundMessage.fromNumber).toBe("whatsapp:+14155551234");
		expect(result.inboundMessage.attachments).toEqual([
			{
				name: "media-1",
				url: "https://api.twilio.com/media/1",
				contentType: "image/jpeg",
			},
			{
				name: "media-2",
				url: "https://api.twilio.com/media/2",
				contentType: "image/png",
			},
		]);
	});

	it("uses default content type when missing", () => {
		const body = buildBody({
			NumMedia: "1",
			MediaUrl0: "https://api.twilio.com/media/123",
		});
		const rawParams = parseRawParams(body);
		const result = validateTwilioPayload(rawParams);

		expect(result.success).toBe(true);
		if (!result.success) {
			return;
		}

		expect(result.inboundMessage.attachments).toEqual([
			{
				name: "media-1",
				url: "https://api.twilio.com/media/123",
				contentType: "application/octet-stream",
			},
		]);
	});

	it("returns validation errors when required fields are missing", () => {
		const body = new URLSearchParams({ Foo: "bar" }).toString();
		const rawParams = parseRawParams(body);
		const result = validateTwilioPayload(rawParams);

		expect(result.success).toBe(false);
		if (result.success) {
			return;
		}

		expect(result.error).toBe("invalid_payload");
		expect(result.issues?.length).toBeGreaterThan(0);
	});

	it("returns error when phone numbers are invalid", () => {
		const body = buildBody({ From: "14155551234" });
		const rawParams = parseRawParams(body);
		const result = validateTwilioPayload(rawParams);

		expect(result.success).toBe(false);
		if (result.success) {
			return;
		}

		expect(result.error).toContain("E.164");
	});
});
