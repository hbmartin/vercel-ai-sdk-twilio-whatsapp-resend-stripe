"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { TemplateVariable } from "@/modules/whatsapp/domain";

export interface TemplateVariableFormProps {
	variables: TemplateVariable[];
	values: Record<number, string>;
	onChange: (values: Record<number, string>) => void;
	disabled?: boolean;
}

export function TemplateVariableForm({
	variables,
	values,
	onChange,
	disabled = false,
}: TemplateVariableFormProps) {
	if (variables.length === 0) {
		return null;
	}

	const handleChange = (index: number, value: string) => {
		onChange({ ...values, [index]: value });
	};

	return (
		<div className="space-y-3">
			<Label className="font-medium text-sm">Variables</Label>
			<div className="space-y-2">
				{variables.map((variable) => (
					<div className="flex items-center gap-3" key={variable.index}>
						<Label
							className="min-w-[60px] text-muted-foreground text-sm"
							htmlFor={`var-${variable.index}`}
						>
							{`{{${variable.index}}}`}
						</Label>
						<Input
							className="flex-1"
							disabled={disabled}
							id={`var-${variable.index}`}
							onChange={(e) => handleChange(variable.index, e.target.value)}
							placeholder={
								variable.exampleValue ?? `Variable ${variable.index}`
							}
							value={values[variable.index] ?? ""}
						/>
					</div>
				))}
			</div>
		</div>
	);
}
