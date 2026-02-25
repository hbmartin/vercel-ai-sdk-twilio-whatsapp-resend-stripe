import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TemplateMessagePreview } from "@/components/admin/templates/template-message-preview";

describe("TemplateMessagePreview", () => {
	it("renders body text without variables", () => {
		render(
			<TemplateMessagePreview
				body="Hello, welcome to our service!"
				variableValues={{}}
			/>,
		);

		expect(screen.getByText("Hello, welcome to our service!")).toBeTruthy();
	});

	it("substitutes variable values", () => {
		render(
			<TemplateMessagePreview
				body="Hello {{1}}, your order {{2}} is ready."
				variableValues={{ 1: "Alice", 2: "#12345" }}
			/>,
		);

		expect(
			screen.getByText("Hello Alice, your order #12345 is ready."),
		).toBeTruthy();
	});

	it("keeps unfilled placeholders in preview", () => {
		render(
			<TemplateMessagePreview
				body="Hello {{1}}, your order {{2}} is ready."
				variableValues={{ 1: "Alice" }}
			/>,
		);

		expect(
			screen.getByText("Hello Alice, your order {{2}} is ready."),
		).toBeTruthy();
	});

	it("shows warning when placeholders are unfilled", () => {
		render(<TemplateMessagePreview body="Hello {{1}}" variableValues={{}} />);

		expect(
			screen.getByText("Some variables have not been filled in yet."),
		).toBeTruthy();
	});

	it("does not show warning when all placeholders are filled", () => {
		render(
			<TemplateMessagePreview
				body="Hello {{1}}"
				variableValues={{ 1: "World" }}
			/>,
		);

		expect(
			screen.queryByText("Some variables have not been filled in yet."),
		).toBeNull();
	});

	it("displays character count", () => {
		render(<TemplateMessagePreview body="Hello World!" variableValues={{}} />);

		expect(screen.getByText("12 characters")).toBeTruthy();
	});

	it("updates character count with substituted values", () => {
		render(
			<TemplateMessagePreview body="Hi {{1}}" variableValues={{ 1: "Bob" }} />,
		);

		expect(screen.getByText("6 characters")).toBeTruthy();
	});
});
