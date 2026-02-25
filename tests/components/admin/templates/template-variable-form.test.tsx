import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TemplateVariableForm } from "@/components/admin/templates/template-variable-form";
import type { TemplateVariable } from "@/modules/whatsapp/domain";

describe("TemplateVariableForm", () => {
	const mockVariables: TemplateVariable[] = [
		{ index: 1, exampleValue: "John" },
		{ index: 2, exampleValue: "Doe" },
	];

	it("renders nothing when no variables", () => {
		const onChange = vi.fn();
		const { container } = render(
			<TemplateVariableForm onChange={onChange} values={{}} variables={[]} />,
		);

		expect(container.firstChild).toBeNull();
	});

	it("renders inputs for each variable", () => {
		const onChange = vi.fn();
		render(
			<TemplateVariableForm
				onChange={onChange}
				values={{}}
				variables={mockVariables}
			/>,
		);

		expect(screen.getByLabelText("{{1}}")).toBeTruthy();
		expect(screen.getByLabelText("{{2}}")).toBeTruthy();
	});

	it("uses exampleValue as placeholder", () => {
		const onChange = vi.fn();
		render(
			<TemplateVariableForm
				onChange={onChange}
				values={{}}
				variables={mockVariables}
			/>,
		);

		const input1 = screen.getByLabelText("{{1}}") as HTMLInputElement;
		expect(input1.placeholder).toBe("John");

		const input2 = screen.getByLabelText("{{2}}") as HTMLInputElement;
		expect(input2.placeholder).toBe("Doe");
	});

	it("displays current values", () => {
		const onChange = vi.fn();
		render(
			<TemplateVariableForm
				onChange={onChange}
				values={{ 1: "Alice", 2: "Smith" }}
				variables={mockVariables}
			/>,
		);

		expect((screen.getByLabelText("{{1}}") as HTMLInputElement).value).toBe(
			"Alice",
		);
		expect((screen.getByLabelText("{{2}}") as HTMLInputElement).value).toBe(
			"Smith",
		);
	});

	it("calls onChange with updated values", () => {
		const onChange = vi.fn();
		render(
			<TemplateVariableForm
				onChange={onChange}
				values={{ 1: "Alice" }}
				variables={mockVariables}
			/>,
		);

		const input2 = screen.getByLabelText("{{2}}");
		fireEvent.change(input2, { target: { value: "Smith" } });

		expect(onChange).toHaveBeenCalledWith({ 1: "Alice", 2: "Smith" });
	});

	it("disables inputs when disabled prop is true", () => {
		const onChange = vi.fn();
		render(
			<TemplateVariableForm
				disabled={true}
				onChange={onChange}
				values={{}}
				variables={mockVariables}
			/>,
		);

		expect((screen.getByLabelText("{{1}}") as HTMLInputElement).disabled).toBe(
			true,
		);
		expect((screen.getByLabelText("{{2}}") as HTMLInputElement).disabled).toBe(
			true,
		);
	});

	it("uses default placeholder when no exampleValue", () => {
		const onChange = vi.fn();
		const variablesWithoutExample: TemplateVariable[] = [{ index: 1 }];
		render(
			<TemplateVariableForm
				onChange={onChange}
				values={{}}
				variables={variablesWithoutExample}
			/>,
		);

		const input = screen.getByLabelText("{{1}}") as HTMLInputElement;
		expect(input.placeholder).toBe("Variable 1");
	});
});
