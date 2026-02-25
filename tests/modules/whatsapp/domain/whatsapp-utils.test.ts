import { describe, expect, it } from "vitest";
import { InvalidWhatsAppWaIdError } from "@/modules/whatsapp/domain/errors";
import {
	asWhatsAppWaId,
	maybeAsWhatsAppWaId,
	toBrandedNumber,
	toWhatsAppNumber,
} from "@/modules/whatsapp/domain/whatsapp-utils";

describe("whatsapp-utils", () => {
	describe("asWhatsAppWaId", () => {
		it("returns branded WaId for valid string", () => {
			const result = asWhatsAppWaId("14155551234");
			expect(result).toBe("14155551234");
		});

		it("trims whitespace from input", () => {
			const result = asWhatsAppWaId("  14155551234  ");
			expect(result).toBe("14155551234");
		});

		it("throws InvalidWhatsAppWaIdError for empty string", () => {
			expect(() => asWhatsAppWaId("")).toThrow(InvalidWhatsAppWaIdError);
		});

		it("throws InvalidWhatsAppWaIdError for whitespace-only string", () => {
			expect(() => asWhatsAppWaId("   ")).toThrow(InvalidWhatsAppWaIdError);
		});

		it("error contains correct message for empty input", () => {
			expect(() => asWhatsAppWaId("")).toThrowError(
				new InvalidWhatsAppWaIdError("cannot be empty"),
			);
		});
	});

	describe("maybeAsWhatsAppWaId", () => {
		it("returns branded WaId for valid string", () => {
			const result = maybeAsWhatsAppWaId("14155551234");
			expect(result).toBe("14155551234");
		});

		it("returns undefined for undefined input", () => {
			const result = maybeAsWhatsAppWaId(undefined);
			expect(result).toBeUndefined();
		});

		it("returns undefined for null input", () => {
			const result = maybeAsWhatsAppWaId(null);
			expect(result).toBeUndefined();
		});

		it("returns undefined for empty string", () => {
			const result = maybeAsWhatsAppWaId("");
			expect(result).toBeUndefined();
		});

		it("returns undefined for whitespace-only string", () => {
			const result = maybeAsWhatsAppWaId("   ");
			expect(result).toBeUndefined();
		});
	});

	describe("toWhatsAppNumber", () => {
		it("prefixes with whatsapp: and formats as E164", () => {
			const result = toWhatsAppNumber("+14155551234");
			expect(result).toBe("whatsapp:+14155551234");
		});

		it("strips existing whatsapp prefix before re-adding", () => {
			const result = toWhatsAppNumber("whatsapp:+14155551234");
			expect(result).toBe("whatsapp:+14155551234");
		});
	});

	describe("toBrandedNumber", () => {
		it("returns WhatsAppNumber for whatsapp-prefixed input", () => {
			const result = toBrandedNumber("whatsapp:+14155551234");
			expect(result).toBe("whatsapp:+14155551234");
		});

		it("returns E164PhoneNumber for non-prefixed input", () => {
			const result = toBrandedNumber("+14155551234");
			expect(result).toBe("+14155551234");
		});
	});
});
