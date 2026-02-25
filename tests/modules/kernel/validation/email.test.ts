import { describe, expect, it } from "vitest";
import { normalizedEmailSchema } from "@/modules/kernel";

describe("normalizedEmailSchema", () => {
	it("normalizes email to lowercase", () => {
		const result = normalizedEmailSchema.parse("Test@Example.COM");
		expect(result).toBe("test@example.com");
	});

	it("trims whitespace from email", () => {
		const result = normalizedEmailSchema.parse("  test@example.com  ");
		expect(result).toBe("test@example.com");
	});

	it("trims and lowercases combined", () => {
		const result = normalizedEmailSchema.parse("  TEST@EXAMPLE.COM  ");
		expect(result).toBe("test@example.com");
	});

	it("rejects invalid email after normalization", () => {
		expect(() => normalizedEmailSchema.parse("not-an-email")).toThrow();
	});

	it("rejects empty string", () => {
		expect(() => normalizedEmailSchema.parse("")).toThrow();
	});

	it("rejects whitespace-only string", () => {
		expect(() => normalizedEmailSchema.parse("   ")).toThrow();
	});
});
