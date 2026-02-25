import { describe, expect, it } from "vitest";
import { normalizeTemplateBodyVariables } from "@/scripts/whatsapp-template-upload/variable-normalization";

describe("normalizeTemplateBodyVariables", () => {
	it("converts named variables to numeric variables", () => {
		const result = normalizeTemplateBodyVariables({
			rowNumber: 1,
			body: "Hello {{customer_name}}, order {{order_id}} is ready.",
		});

		expect(result).toEqual({
			normalizedBody: "Hello {{1}}, order {{2}} is ready.",
			variableMode: "named",
		});
	});

	it("keeps numeric variables unchanged", () => {
		const result = normalizeTemplateBodyVariables({
			rowNumber: 2,
			body: "Hello {{1}}, order {{2}} is ready.",
		});

		expect(result).toEqual({
			normalizedBody: "Hello {{1}}, order {{2}} is ready.",
			variableMode: "numeric",
		});
	});

	it("keeps body unchanged when no variables exist", () => {
		const result = normalizeTemplateBodyVariables({
			rowNumber: 3,
			body: "Hello there",
		});

		expect(result).toEqual({
			normalizedBody: "Hello there",
			variableMode: "none",
		});
	});

	it("throws when named and numeric variables are mixed", () => {
		expect(() =>
			normalizeTemplateBodyVariables({
				rowNumber: 4,
				body: "Hello {{1}} and {{customer_name}}",
			}),
		).toThrow("cannot mix named and numeric variables");
	});
});
