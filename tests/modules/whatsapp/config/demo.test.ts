import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toE164PhoneNumber } from "@/modules/kernel/domain";

describe("modules/whatsapp/config/demo", () => {
	beforeEach(() => {
		vi.resetModules();
		process.env["NODE_ENV"] = "test";
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	describe("getDemoConfig", () => {
		it("returns a function that matches demo phone numbers", async () => {
			process.env["DEMO_PHONE_NUMBERS"] = "+14155551234,+14155555678";

			const { getDemoConfig } = await import("@/modules/whatsapp/config/demo");
			const config = getDemoConfig();

			expect(config.isDemoPhoneNumber(toE164PhoneNumber("+14155551234"))).toBe(
				true,
			);
			expect(config.isDemoPhoneNumber(toE164PhoneNumber("+14155555678"))).toBe(
				true,
			);
			expect(config.isDemoPhoneNumber(toE164PhoneNumber("+19999999999"))).toBe(
				false,
			);
		});

		it("handles empty env var", async () => {
			process.env["DEMO_PHONE_NUMBERS"] = "";

			const { getDemoConfig } = await import("@/modules/whatsapp/config/demo");
			const config = getDemoConfig();

			expect(config.isDemoPhoneNumber(toE164PhoneNumber("+14155551234"))).toBe(
				false,
			);
		});

		it("handles missing env var", async () => {
			delete process.env["DEMO_PHONE_NUMBERS"];

			const { getDemoConfig } = await import("@/modules/whatsapp/config/demo");
			const config = getDemoConfig();

			expect(config.isDemoPhoneNumber(toE164PhoneNumber("+14155551234"))).toBe(
				false,
			);
		});

		it("trims whitespace around phone numbers", async () => {
			process.env["DEMO_PHONE_NUMBERS"] =
				" \n+14155551234 \t,   +14155555678  ";

			const { getDemoConfig } = await import("@/modules/whatsapp/config/demo");
			const config = getDemoConfig();

			expect(config.isDemoPhoneNumber(toE164PhoneNumber("+14155551234"))).toBe(
				true,
			);
			expect(config.isDemoPhoneNumber(toE164PhoneNumber("+14155555678"))).toBe(
				true,
			);
		});

		it("rejects invalid E.164 phone number entries", async () => {
			process.env["DEMO_PHONE_NUMBERS"] =
				"+14155551234,not-a-number,+14155555678";

			const { getDemoConfig } = await import("@/modules/whatsapp/config/demo");

			expect(() => getDemoConfig()).toThrow(
				"Invalid environment configuration",
			);
			expect(() => getDemoConfig()).toThrow("DEMO_PHONE_NUMBERS");
		});

		it("rejects non-E.164 formatting even when entries have whitespace", async () => {
			process.env["DEMO_PHONE_NUMBERS"] = " +14155551234 , +1 (415) 555-5678 ";

			const { getDemoConfig } = await import("@/modules/whatsapp/config/demo");

			expect(() => getDemoConfig()).toThrow(
				"Invalid environment configuration",
			);
			expect(() => getDemoConfig()).toThrow("DEMO_PHONE_NUMBERS");
		});

		it("deduplicates phone numbers", async () => {
			process.env["DEMO_PHONE_NUMBERS"] =
				"+14155551234,+14155551234,+14155551234";

			const { getDemoConfig } = await import("@/modules/whatsapp/config/demo");
			const config = getDemoConfig();

			expect(config.isDemoPhoneNumber(toE164PhoneNumber("+14155551234"))).toBe(
				true,
			);
		});

		it("returns cached config on subsequent calls", async () => {
			process.env["DEMO_PHONE_NUMBERS"] = "+14155551234";

			const { getDemoConfig } = await import("@/modules/whatsapp/config/demo");
			const config1 = getDemoConfig();
			const config2 = getDemoConfig();

			expect(config1).toBe(config2);
		});
	});
});
