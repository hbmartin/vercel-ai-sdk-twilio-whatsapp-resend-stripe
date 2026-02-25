"use client";

import { useMemo, useState } from "react";
import {
	convertNamedToNumericBody,
	extractNamedVariables,
	type NamedVariable,
} from "@/modules/whatsapp/domain/template";
import {
	combineValidationResults,
	type ValidationIssue,
	validateBodyLength,
	validateBodyNotEmpty,
	validateNamedVariableBody,
	validateNoMultipleNewlines,
} from "@/modules/whatsapp/domain/template-validation";

export interface UseTemplateBodyValidationResult {
	/** The current body text with named variables */
	body: string;
	/** Set the body text */
	setBody: (value: string) => void;
	/** Extracted named variables in order of appearance */
	namedVariables: NamedVariable[];
	/** Body converted to Twilio's numeric format */
	numericBody: string;
	/** Validation errors (blocking) */
	errors: ValidationIssue[];
	/** Validation warnings (non-blocking) */
	warnings: ValidationIssue[];
	/** Whether the body is valid (no errors) */
	isValid: boolean;
}

/**
 * Hook for real-time template body validation with named variables.
 * Extracts named variables, validates the body, and converts to numeric format.
 */
export function useTemplateBodyValidation(
	initialBody = "",
): UseTemplateBodyValidationResult {
	const [body, setBody] = useState(initialBody);

	const validationResult = useMemo(() => {
		// Validate body structure (empty, length, newlines)
		const structureResult = combineValidationResults(
			validateBodyNotEmpty(body),
			validateBodyLength(body),
			validateNoMultipleNewlines(body),
		);

		// Only validate named variables if body is not empty
		if (body.trim().length === 0) {
			return structureResult;
		}

		// Validate named variable syntax and names
		const namedVarResult = validateNamedVariableBody(body);

		return combineValidationResults(structureResult, namedVarResult);
	}, [body]);

	const namedVariables = useMemo(() => extractNamedVariables(body), [body]);

	const numericBody = useMemo(
		() => convertNamedToNumericBody(body, namedVariables),
		[body, namedVariables],
	);

	return {
		body,
		setBody,
		namedVariables,
		numericBody,
		errors: validationResult.errors,
		warnings: validationResult.warnings,
		isValid: validationResult.valid,
	};
}
