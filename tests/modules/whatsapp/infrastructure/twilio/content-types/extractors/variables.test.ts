import { describe, expect, it } from "vitest";
import { extractVariablesWithExamples } from "@/modules/whatsapp/infrastructure/twilio/content-types/extractors/variables";

describe("extractVariablesWithExamples", () => {
	it("returns empty array for body with no variables", () => {
		const result = extractVariablesWithExamples({}, "Hello world!");
		expect(result).toEqual([]);
	});

	it("extracts variables from body without examples", () => {
		const result = extractVariablesWithExamples({}, "Hello {{1}}, welcome!");

		expect(result).toEqual([{ index: 1 }]);
	});

	it("extracts multiple variables from body", () => {
		const result = extractVariablesWithExamples(
			{},
			"Hi {{1}}, your order {{2}} is ready",
		);

		expect(result).toEqual([{ index: 1 }, { index: 2 }]);
	});

	it("adds example values from twilio/text variables", () => {
		const types = {
			"twilio/text": {
				body: "Hello {{1}}!",
				variables: {
					"1": "John",
				},
			},
		};

		const result = extractVariablesWithExamples(types, "Hello {{1}}!");

		expect(result).toEqual([{ index: 1, exampleValue: "John" }]);
	});

	it("adds example values for multiple variables", () => {
		const types = {
			"twilio/text": {
				body: "Hi {{1}}, your order {{2}} ships on {{3}}",
				variables: {
					"1": "Jane",
					"2": "ORD-123",
					"3": "Monday",
				},
			},
		};

		const result = extractVariablesWithExamples(
			types,
			"Hi {{1}}, your order {{2}} ships on {{3}}",
		);

		expect(result).toEqual([
			{ index: 1, exampleValue: "Jane" },
			{ index: 2, exampleValue: "ORD-123" },
			{ index: 3, exampleValue: "Monday" },
		]);
	});

	it("returns variables without examples when twilio/text has no variables property", () => {
		const types = {
			"twilio/text": {
				body: "Hello {{1}}!",
			},
		};

		const result = extractVariablesWithExamples(types, "Hello {{1}}!");

		expect(result).toEqual([{ index: 1 }]);
	});

	it("returns variables without examples when twilio/text is invalid schema", () => {
		const types = {
			"twilio/text": "not an object",
		};

		const result = extractVariablesWithExamples(types, "Hello {{1}}!");

		expect(result).toEqual([{ index: 1 }]);
	});

	it("handles partial variable examples", () => {
		const types = {
			"twilio/text": {
				body: "Hi {{1}}, your code is {{2}}",
				variables: {
					"1": "User",
				},
			},
		};

		const result = extractVariablesWithExamples(
			types,
			"Hi {{1}}, your code is {{2}}",
		);

		expect(result).toEqual([{ index: 1, exampleValue: "User" }, { index: 2 }]);
	});

	it("ignores other content types", () => {
		const types = {
			"twilio/media": {
				body: "Hello {{1}}!",
				variables: { "1": "World" },
			},
		};

		const result = extractVariablesWithExamples(types, "Hello {{1}}!");

		expect(result).toEqual([{ index: 1 }]);
	});
});
