import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
	areAllVariablesFilled,
	TemplateBadges,
	TemplateErrorAlert,
} from "@/components/admin/templates/template-dialog-shared";
import type { Template } from "@/modules/whatsapp/domain";

describe("areAllVariablesFilled", () => {
	const createTemplate = (
		variables: Array<{ index: number; exampleValue: string }>,
	): Template => ({
		sid: "HX123",
		friendlyName: "Test Template",
		language: "en",
		contentType: "twilio/text",
		body: "Hello {{1}}",
		variables,
	});

	it("returns true when template is null", () => {
		expect(areAllVariablesFilled(null, {})).toBe(true);
	});

	it("returns true when template has no variables", () => {
		const template = createTemplate([]);
		expect(areAllVariablesFilled(template, {})).toBe(true);
	});

	it("returns true when all variables are filled", () => {
		const template = createTemplate([
			{ index: 1, exampleValue: "John" },
			{ index: 2, exampleValue: "Doe" },
		]);
		expect(areAllVariablesFilled(template, { 1: "Jane", 2: "Smith" })).toBe(
			true,
		);
	});

	it("returns false when a variable is missing", () => {
		const template = createTemplate([
			{ index: 1, exampleValue: "John" },
			{ index: 2, exampleValue: "Doe" },
		]);
		expect(areAllVariablesFilled(template, { 1: "Jane" })).toBe(false);
	});

	it("returns false when a variable is empty string", () => {
		const template = createTemplate([{ index: 1, exampleValue: "John" }]);
		expect(areAllVariablesFilled(template, { 1: "" })).toBe(false);
	});

	it("returns false when a variable is whitespace only", () => {
		const template = createTemplate([{ index: 1, exampleValue: "John" }]);
		expect(areAllVariablesFilled(template, { 1: "   " })).toBe(false);
	});
});

describe("TemplateBadges", () => {
	it("renders language badge", () => {
		render(<TemplateBadges contentType="twilio/text" language="en" />);
		expect(screen.getByText("en")).toBeTruthy();
	});

	it("renders content type badge", () => {
		render(<TemplateBadges contentType="twilio/text" language="en" />);
		expect(screen.getByText("twilio/text")).toBeTruthy();
	});
});

describe("TemplateErrorAlert", () => {
	it("renders error message", () => {
		render(<TemplateErrorAlert error="Something went wrong" />);
		expect(screen.getByText("Something went wrong")).toBeTruthy();
	});

	it("applies destructive styling", () => {
		render(<TemplateErrorAlert error="Error message" />);
		const alert = screen.getByText("Error message");
		expect(alert.className).toContain("text-destructive");
	});
});
