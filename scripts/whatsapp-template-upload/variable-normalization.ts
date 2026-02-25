import { ValidationError } from "@/modules/kernel/domain";
import {
	convertNamedToNumericBody,
	extractNamedVariables,
} from "@/modules/whatsapp/domain/template";

export type TemplateBodyVariableMode = "none" | "named" | "numeric";

export interface NormalizedTemplateBody {
	normalizedBody: string;
	variableMode: TemplateBodyVariableMode;
}

const NUMERIC_VARIABLE_REGEX = /\{\{\d+\}\}/;

export function normalizeTemplateBodyVariables(params: {
	body: string;
	rowNumber: number;
}): NormalizedTemplateBody {
	const namedVariables = extractNamedVariables(params.body);
	const hasNamedVariables = namedVariables.length > 0;
	const hasNumericVariables = NUMERIC_VARIABLE_REGEX.test(params.body);

	if (hasNamedVariables && hasNumericVariables) {
		throw new ValidationError(
			`Row ${params.rowNumber}: body cannot mix named and numeric variables in the same template.`,
		);
	}

	if (hasNamedVariables) {
		return {
			normalizedBody: convertNamedToNumericBody(params.body, namedVariables),
			variableMode: "named",
		};
	}

	if (hasNumericVariables) {
		return {
			normalizedBody: params.body,
			variableMode: "numeric",
		};
	}

	return {
		normalizedBody: params.body,
		variableMode: "none",
	};
}
