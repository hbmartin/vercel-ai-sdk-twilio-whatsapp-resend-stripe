import { describe, expect, it } from "vitest";
import { validatePaginationParams } from "@/modules/admin/domain/validation";
import { ValidationError } from "@/modules/kernel/domain/errors";

describe("validatePaginationParams", () => {
	describe("valid inputs", () => {
		it("accepts valid page and limit", () => {
			expect(() => validatePaginationParams(1, 10)).not.toThrow();
		});

		it("accepts minimum valid values", () => {
			expect(() => validatePaginationParams(1, 1)).not.toThrow();
		});

		it("accepts maximum limit", () => {
			expect(() => validatePaginationParams(1, 100)).not.toThrow();
		});

		it("accepts large page numbers", () => {
			expect(() => validatePaginationParams(1000, 50)).not.toThrow();
		});
	});

	describe("invalid page", () => {
		it("throws for page less than 1", () => {
			expect(() => validatePaginationParams(0, 10)).toThrow(ValidationError);
		});

		it("throws for negative page", () => {
			expect(() => validatePaginationParams(-1, 10)).toThrow(ValidationError);
		});

		it("throws for non-integer page", () => {
			expect(() => validatePaginationParams(1.5, 10)).toThrow(ValidationError);
		});

		it("includes page field error details", () => {
			try {
				validatePaginationParams(0, 10);
			} catch (error) {
				expect(error).toBeInstanceOf(ValidationError);
				const validationError = error as ValidationError;
				expect(validationError.fieldErrors["page"]).toBeDefined();
				expect(validationError.fieldErrors["page"][0]).toContain("Page");
			}
		});
	});

	describe("invalid limit", () => {
		it("throws for limit less than 1", () => {
			expect(() => validatePaginationParams(1, 0)).toThrow(ValidationError);
		});

		it("throws for negative limit", () => {
			expect(() => validatePaginationParams(1, -5)).toThrow(ValidationError);
		});

		it("throws for limit greater than 100", () => {
			expect(() => validatePaginationParams(1, 101)).toThrow(ValidationError);
		});

		it("throws for non-integer limit", () => {
			expect(() => validatePaginationParams(1, 10.5)).toThrow(ValidationError);
		});

		it("includes limit field error details", () => {
			try {
				validatePaginationParams(1, 0);
			} catch (error) {
				expect(error).toBeInstanceOf(ValidationError);
				const validationError = error as ValidationError;
				expect(validationError.fieldErrors["limit"]).toBeDefined();
				expect(validationError.fieldErrors["limit"][0]).toContain("Limit");
			}
		});
	});

	describe("multiple invalid params", () => {
		it("includes errors for both page and limit when both invalid", () => {
			try {
				validatePaginationParams(0, 0);
			} catch (error) {
				expect(error).toBeInstanceOf(ValidationError);
				const validationError = error as ValidationError;
				expect(validationError.fieldErrors["page"]).toBeDefined();
				expect(validationError.fieldErrors["limit"]).toBeDefined();
			}
		});

		it("has correct error message", () => {
			try {
				validatePaginationParams(0, 0);
			} catch (error) {
				expect(error).toBeInstanceOf(ValidationError);
				const validationError = error as ValidationError;
				expect(validationError.message).toBe("Invalid pagination parameters");
			}
		});
	});
});
