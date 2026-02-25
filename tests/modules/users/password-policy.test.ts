import { describe, expect, it } from "vitest";
import {
	PASSWORD_MIN_LENGTH,
	passwordSchema,
} from "@/modules/users/domain/password-policy";

describe("passwordSchema", () => {
	it("accepts a strong password that satisfies all policy checks", () => {
		const result = passwordSchema.parse("StrongPass123!");

		expect(result).toBe("StrongPass123!");
	});

	it("rejects passwords shorter than the minimum length", () => {
		expect(() => passwordSchema.parse("S1!short")).toThrow(
			`Password must be at least ${PASSWORD_MIN_LENGTH} characters long`,
		);
	});

	it("rejects passwords that do not include enough character classes", () => {
		expect(() => passwordSchema.parse("alllowercase12")).toThrow(
			"Password must include at least 3 of: lowercase, uppercase, number, symbol",
		);
	});

	it("rejects common breached passwords", () => {
		expect(() => passwordSchema.parse("password123!")).toThrow(
			"Password is too common; choose a less predictable password",
		);
	});
});
