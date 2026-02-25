import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parseOptional } from "@/modules/kernel";

describe("parseOptional", () => {
	const StringSchema = z.string();
	const NumberSchema = z.number();
	const EnumSchema = z.enum(["grant", "revoke"]);
	const TransformSchema = z
		.string()
		.transform((s) => s.trim())
		.refine((s) => s.length > 0);

	describe("with valid input", () => {
		it("returns parsed string for valid string input", () => {
			expect(parseOptional(StringSchema, "hello")).toBe("hello");
		});

		it("returns parsed number for valid number input", () => {
			expect(parseOptional(NumberSchema, 42)).toBe(42);
		});

		it("returns parsed enum value for valid enum input", () => {
			expect(parseOptional(EnumSchema, "grant")).toBe("grant");
			expect(parseOptional(EnumSchema, "revoke")).toBe("revoke");
		});

		it("applies transformations and returns transformed value", () => {
			expect(parseOptional(TransformSchema, "  hello  ")).toBe("hello");
		});
	});

	describe("with invalid input", () => {
		it("returns undefined for type mismatch", () => {
			expect(parseOptional(StringSchema, 123)).toBeUndefined();
			expect(parseOptional(NumberSchema, "not a number")).toBeUndefined();
		});

		it("returns undefined for invalid enum value", () => {
			expect(parseOptional(EnumSchema, "invalid")).toBeUndefined();
			expect(parseOptional(EnumSchema, "GRANT")).toBeUndefined();
		});

		it("returns undefined when refinement fails", () => {
			expect(parseOptional(TransformSchema, "   ")).toBeUndefined();
		});
	});

	describe("with undefined and null input", () => {
		it("returns undefined for undefined input", () => {
			expect(parseOptional(StringSchema, undefined)).toBeUndefined();
		});

		it("returns undefined for null input", () => {
			expect(parseOptional(StringSchema, null)).toBeUndefined();
		});
	});

	describe("with complex schemas", () => {
		const ObjectSchema = z.object({
			name: z.string(),
			age: z.number(),
		});

		it("returns parsed object for valid object input", () => {
			const input = { name: "John", age: 30 };
			expect(parseOptional(ObjectSchema, input)).toEqual(input);
		});

		it("returns undefined for invalid object input", () => {
			expect(parseOptional(ObjectSchema, { name: "John" })).toBeUndefined();
			expect(
				parseOptional(ObjectSchema, { name: 123, age: 30 }),
			).toBeUndefined();
		});
	});
});
