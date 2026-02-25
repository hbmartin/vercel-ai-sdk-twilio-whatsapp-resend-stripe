import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("modules/whatsapp/config/sender", () => {
	const originalWhatsAppFrom = process.env.TWILIO_WHATSAPP_FROM;

	beforeEach(() => {
		vi.resetModules();
		vi.unstubAllEnvs();
		delete process.env.TWILIO_WHATSAPP_FROM;
	});

	afterEach(() => {
		vi.unstubAllEnvs();
		if (originalWhatsAppFrom !== undefined) {
			process.env.TWILIO_WHATSAPP_FROM = originalWhatsAppFrom;
		} else {
			delete process.env.TWILIO_WHATSAPP_FROM;
		}
	});

	it("returns the validated WhatsApp sender number", async () => {
		vi.stubEnv("TWILIO_WHATSAPP_FROM", "+15551234567");

		const { getWhatsAppSenderNumber } = await import(
			"@/modules/whatsapp/config/sender"
		);

		expect(getWhatsAppSenderNumber()).toBe("+15551234567");
	});

	it("throws when the sender number is missing", async () => {
		const { getWhatsAppSenderNumber } = await import(
			"@/modules/whatsapp/config/sender"
		);

		expect(() => getWhatsAppSenderNumber()).toThrow(
			"Invalid environment configuration",
		);
	});

	it("throws when the sender number is not valid E.164", async () => {
		vi.stubEnv("TWILIO_WHATSAPP_FROM", "12345");

		const { getWhatsAppSenderNumber } = await import(
			"@/modules/whatsapp/config/sender"
		);

		expect(() => getWhatsAppSenderNumber()).toThrow(
			"Invalid environment configuration",
		);
	});
});
