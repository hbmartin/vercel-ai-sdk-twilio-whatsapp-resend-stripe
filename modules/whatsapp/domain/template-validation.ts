/**
 * WhatsApp Template Validation Rules
 *
 * Pure validation functions for template content.
 * Separates blocking errors (prevent submission) from warnings (allow with acknowledgment).
 */

import type { TemplateVariable } from "./template";

/**
 * Validation result types using discriminated unions.
 */
export type ValidationSeverity = "error" | "warning";

export interface ValidationIssue {
	severity: ValidationSeverity;
	code: string;
	message: string;
	field?: string;
}

export interface ValidationResult {
	valid: boolean;
	errors: ValidationIssue[];
	warnings: ValidationIssue[];
}

/**
 * Combines multiple validation results into one.
 */
export function combineValidationResults(
	...results: ValidationResult[]
): ValidationResult {
	const errors: ValidationIssue[] = [];
	const warnings: ValidationIssue[] = [];

	for (const result of results) {
		errors.push(...result.errors);
		warnings.push(...result.warnings);
	}

	return {
		valid: errors.length === 0,
		errors,
		warnings,
	};
}

/**
 * Creates a passing validation result.
 */
function pass(): ValidationResult {
	return { valid: true, errors: [], warnings: [] };
}

/**
 * Creates a failing validation result with an error.
 */
function fail(code: string, message: string, field?: string): ValidationResult {
	const error: ValidationIssue = { severity: "error", code, message };
	if (field) {
		error.field = field;
	}
	return {
		valid: false,
		errors: [error],
		warnings: [],
	};
}

/**
 * Creates a passing validation result with a warning.
 */
function warn(code: string, message: string, field?: string): ValidationResult {
	const warning: ValidationIssue = { severity: "warning", code, message };
	if (field) {
		warning.field = field;
	}
	return {
		valid: true,
		errors: [],
		warnings: [warning],
	};
}

// ============================================================================
// VALIDATOR FACTORIES
// ============================================================================

/**
 * Configuration for count range validation.
 */
interface CountValidationConfig {
	min?: number;
	max: number;
	field: string;
	codes: { tooFew?: string; tooMany: string };
	messages: { tooFew?: string; tooMany: string };
}

/**
 * Factory for count range validators.
 * Validates that a count is within a min/max range.
 */
function createCountValidator(config: CountValidationConfig) {
	return (count: number): ValidationResult => {
		if (config.min !== undefined && count < config.min) {
			const code = config.codes.tooFew ?? "count_below_minimum";
			const message =
				config.messages.tooFew ?? `Minimum ${config.min} required`;
			return fail(code, message, config.field);
		}
		if (count > config.max) {
			return fail(config.codes.tooMany, config.messages.tooMany, config.field);
		}
		return pass();
	};
}

/**
 * Factory for simple regex-based validators.
 * If the regex matches, the validation fails.
 */
function createRegexValidator(
	regex: RegExp,
	code: string,
	message: string,
	field?: string,
) {
	return (input: string): ValidationResult =>
		regex.test(input) ? fail(code, message, field) : pass();
}

/**
 * Factory for required field validators.
 * Validates that a string value is not empty.
 */
function createRequiredValidator(code: string, message: string, field: string) {
	return (value: string): ValidationResult =>
		!value || value.trim().length === 0 ? fail(code, message, field) : pass();
}

/**
 * Factory for position validators that check if variables appear at start/end.
 */
function createPositionValidator(
	startsWithRegex: RegExp,
	endsWithRegex: RegExp,
) {
	return (body: string): ValidationResult => {
		const issues: ValidationIssue[] = [];
		if (startsWithRegex.test(body)) {
			issues.push({
				severity: "error",
				code: "VARIABLE_AT_START",
				message:
					"Template body cannot start with a variable. Add text before the first variable.",
				field: "body",
			});
		}
		if (endsWithRegex.test(body)) {
			issues.push({
				severity: "error",
				code: "VARIABLE_AT_END",
				message:
					"Template body cannot end with a variable. Add text after the last variable.",
				field: "body",
			});
		}
		if (issues.length > 0) {
			return { valid: false, errors: issues, warnings: [] };
		}
		return pass();
	};
}

// ============================================================================
// BLOCKING VALIDATION RULES (prevent submission)
// ============================================================================

/**
 * Template name must be lowercase alphanumeric with underscores.
 */
const VALID_NAME_REGEX = /^[a-z0-9_]+$/;

export function validateTemplateName(name: string): ValidationResult {
	if (!name || name.trim().length === 0) {
		return fail(
			"TEMPLATE_NAME_EMPTY",
			"Template name is required.",
			"friendlyName",
		);
	}

	if (name.length > 512) {
		return fail(
			"TEMPLATE_NAME_TOO_LONG",
			"Template name must be 512 characters or less.",
			"friendlyName",
		);
	}

	if (!VALID_NAME_REGEX.test(name)) {
		return fail(
			"TEMPLATE_NAME_INVALID_CHARS",
			"Template name must contain only lowercase letters, numbers, and underscores.",
			"friendlyName",
		);
	}

	return pass();
}

/**
 * Variables must be numbered sequentially starting from 1.
 * No gaps allowed (e.g., {{1}}, {{3}} without {{2}}).
 */
export function validateVariableSequence(
	variables: TemplateVariable[],
): ValidationResult {
	if (variables.length === 0) {
		return pass();
	}

	const indices = variables.map((v) => v.index).sort((a, b) => a - b);

	// First variable must be 1
	const firstIndex = indices[0];
	if (firstIndex !== 1) {
		return fail(
			"VARIABLE_SEQUENCE_START",
			"Variables must start from {{1}}.",
			"body",
		);
	}

	// Check for gaps
	for (let i = 1; i < indices.length; i++) {
		const current = indices[i];
		const previous = indices[i - 1];
		if (current === undefined || previous === undefined) {
			continue;
		}
		if (current !== previous + 1) {
			return fail(
				"VARIABLE_SEQUENCE_GAP",
				`Variable sequence has a gap. Found {{${current}}} but missing {{${previous + 1}}}.`,
				"body",
			);
		}
	}

	return pass();
}

/**
 * Variables must not be adjacent (e.g., {{1}}{{2}}).
 * WhatsApp requires at least one character between variables.
 */
const ADJACENT_VARIABLES_REGEX = /(\{\{\d+\}\})\s*(\{\{\d+\}\})/;

function validateNoAdjacentVariablesWithRegex(params: {
	body: string;
	regex: RegExp;
}): ValidationResult {
	const match = params.regex.exec(params.body);
	const first = match?.[1];
	const second = match?.[2];
	if (first && second) {
		return fail(
			"VARIABLES_ADJACENT",
			`Variables ${first} and ${second} cannot be adjacent. Add text between variables.`,
			"body",
		);
	}
	return pass();
}

export function validateNoAdjacentVariables(body: string): ValidationResult {
	return validateNoAdjacentVariablesWithRegex({
		body,
		regex: ADJACENT_VARIABLES_REGEX,
	});
}

/**
 * Variables must not be at the start or end of the body.
 * WhatsApp requires fixed text before and after variables.
 */
const STARTS_WITH_VARIABLE_REGEX = /^\s*\{\{\d+\}\}/;
const ENDS_WITH_VARIABLE_REGEX = /\{\{\d+\}\}\s*$/;

export const validateVariablePosition = createPositionValidator(
	STARTS_WITH_VARIABLE_REGEX,
	ENDS_WITH_VARIABLE_REGEX,
);

/**
 * Body must not contain multiple sequential newlines.
 * WhatsApp templates don't support multiple blank lines.
 */
const MULTIPLE_NEWLINES_REGEX = /\n{3,}/;

export const validateNoMultipleNewlines = createRegexValidator(
	MULTIPLE_NEWLINES_REGEX,
	"MULTIPLE_NEWLINES",
	"Template body cannot contain more than one consecutive blank line.",
	"body",
);

/**
 * Body must not be empty.
 */
export const validateBodyNotEmpty = createRequiredValidator(
	"BODY_EMPTY",
	"Template body is required.",
	"body",
);

/**
 * Body must not exceed WhatsApp's 1024 character limit.
 */
const MAX_BODY_LENGTH = 1024;

export function validateBodyLength(body: string): ValidationResult {
	if (body.length > MAX_BODY_LENGTH) {
		return fail(
			"BODY_TOO_LONG",
			`Template body must be ${MAX_BODY_LENGTH} characters or less. Current length: ${body.length}.`,
			"body",
		);
	}

	return pass();
}

/**
 * Quick reply buttons must have between 1-3 options.
 */
const validateQuickReplyCountInternal = createCountValidator({
	min: 1,
	max: 3,
	field: "quickReplies",
	codes: { tooFew: "QUICK_REPLY_EMPTY", tooMany: "QUICK_REPLY_TOO_MANY" },
	messages: {
		tooFew: "At least one quick reply option is required.",
		tooMany: "Maximum 3 quick reply options allowed.",
	},
});

export function validateQuickReplyCount(
	quickReplies: string[],
): ValidationResult {
	return validateQuickReplyCountInternal(quickReplies.length);
}

/**
 * Call-to-action buttons must have between 1-2 buttons.
 */
export const validateCallToActionButtonCount = createCountValidator({
	min: 1,
	max: 2,
	field: "buttons",
	codes: { tooFew: "CTA_BUTTONS_EMPTY", tooMany: "CTA_BUTTONS_TOO_MANY" },
	messages: {
		tooFew: "At least one button is required for call-to-action templates.",
		tooMany: "Maximum 2 buttons allowed for call-to-action templates.",
	},
});

/**
 * Card buttons must have between 0-3 buttons.
 */
export const validateCardButtonCount = createCountValidator({
	max: 3,
	field: "buttons",
	codes: { tooMany: "CARD_BUTTONS_TOO_MANY" },
	messages: { tooMany: "Maximum 3 buttons allowed for card templates." },
});

/**
 * Carousel must have between 2-10 cards.
 */
export const validateCarouselCardCount = createCountValidator({
	min: 2,
	max: 10,
	field: "cards",
	codes: {
		tooFew: "CAROUSEL_CARDS_TOO_FEW",
		tooMany: "CAROUSEL_CARDS_TOO_MANY",
	},
	messages: {
		tooFew: "Carousel templates require at least 2 cards.",
		tooMany: "Maximum 10 cards allowed for carousel templates.",
	},
});

/**
 * List-picker must have between 1-10 items.
 */
export const validateListPickerItemCount = createCountValidator({
	min: 1,
	max: 10,
	field: "items",
	codes: {
		tooFew: "LIST_PICKER_ITEMS_EMPTY",
		tooMany: "LIST_PICKER_ITEMS_TOO_MANY",
	},
	messages: {
		tooFew: "At least one item is required for list-picker templates.",
		tooMany: "Maximum 10 items allowed for list-picker templates.",
	},
});

/**
 * List-picker button text is required.
 */
export const validateListPickerButton = createRequiredValidator(
	"LIST_PICKER_BUTTON_EMPTY",
	"Button text is required for list-picker templates.",
	"button",
);

// ============================================================================
// NAMED VARIABLE VALIDATION RULES
// ============================================================================

// Regex patterns for named variable validation (at top level for performance)
const UNCLOSED_OPEN_BRACKET_REGEX = /\{\{(?![^{}]*\}\})/;
const UNCLOSED_CLOSE_BRACKET_REGEX = /(?<!\{\{[^{}]*)}}/;
const BRACKET_PAIR_REGEX = /\{\{[^{}]*\}\}/g;
const CLOSING_BRACKETS_REGEX = /\}\}/g;
const EMPTY_BRACKETS_REGEX = /\{\{\s*\}\}/;
const STARTS_WITH_DIGIT_REGEX = /^\d/;
const VALID_VARIABLE_NAME_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const NUMERIC_ONLY_REGEX = /^\d+$/;
// Patterns for any variable (named or numeric) - used for position validation
const STARTS_WITH_ANY_VARIABLE_REGEX = /^\s*\{\{[^{}]+\}\}/;
const ENDS_WITH_ANY_VARIABLE_REGEX = /\{\{[^{}]+\}\}\s*$/;
const ADJACENT_ANY_VARIABLES_REGEX = /(\{\{[^{}]+\}\})\s*(\{\{[^{}]+\}\})/;

/**
 * Validates bracket syntax for named variables.
 * Only paired `{{` and `}}` are allowed, never single `{` or `}`.
 */
export function validateBracketSyntax(body: string): ValidationResult {
	// Check for unclosed opening brackets
	// Match {{ that is not followed by content and }}
	const unclosedOpenMatch = UNCLOSED_OPEN_BRACKET_REGEX.exec(body);
	if (unclosedOpenMatch) {
		return fail(
			"BRACKET_UNCLOSED_OPEN",
			"Unclosed opening bracket '{{' found. Each '{{' must have a matching '}}'.",
			"body",
		);
	}

	// Check for unmatched closing brackets
	// Match }} that is not preceded by {{
	const unclosedCloseMatch = UNCLOSED_CLOSE_BRACKET_REGEX.exec(body);
	if (unclosedCloseMatch) {
		// Make sure it's actually unmatched by checking the full pattern
		const bracketPairs = body.match(BRACKET_PAIR_REGEX) ?? [];
		const closingBrackets = body.match(CLOSING_BRACKETS_REGEX) ?? [];
		if (closingBrackets.length > bracketPairs.length) {
			return fail(
				"BRACKET_UNCLOSED_CLOSE",
				"Unmatched closing bracket '}}' found. Each '}}' must have a matching '{{'.",
				"body",
			);
		}
	}

	// Check for single braces (not part of {{ or }})
	// Remove all valid {{ and }} pairs first, then check for remaining braces
	const withoutPairs = body.replace(BRACKET_PAIR_REGEX, "");
	if (withoutPairs.includes("{")) {
		return fail(
			"BRACKET_SINGLE_OPEN",
			"Single '{' is not allowed. Use '{{' for variables.",
			"body",
		);
	}
	if (withoutPairs.includes("}")) {
		return fail(
			"BRACKET_SINGLE_CLOSE",
			"Single '}' is not allowed. Use '}}' for variables.",
			"body",
		);
	}

	return pass();
}

/**
 * Validates that there are no empty brackets `{{}}`.
 */
export const validateNoEmptyBrackets = createRegexValidator(
	EMPTY_BRACKETS_REGEX,
	"BRACKET_EMPTY",
	"Empty brackets '{{}}' are not allowed. Variable name is required.",
	"body",
);

/**
 * Validates that there are no nested brackets like `{{{` or `}}}`.
 */
const NESTED_BRACKETS_REGEX = /\{{3,}|\}{3,}/;
export const validateNoNestedBrackets = createRegexValidator(
	NESTED_BRACKETS_REGEX,
	"BRACKET_NESTED",
	"Nested brackets like '{{{' or '}}}' are not allowed.",
	"body",
);

/**
 * Validates that a variable name does not start with a number.
 */
export function validateVariableName(name: string): ValidationResult {
	if (!name || name.trim().length === 0) {
		return fail(
			"VARIABLE_NAME_EMPTY",
			"Variable name cannot be empty.",
			"body",
		);
	}

	if (STARTS_WITH_DIGIT_REGEX.test(name)) {
		return fail(
			"VARIABLE_NAME_STARTS_WITH_NUMBER",
			`Variable name '${name}' cannot start with a number.`,
			"body",
		);
	}

	// Must be alphanumeric with underscores
	if (!VALID_VARIABLE_NAME_REGEX.test(name)) {
		return fail(
			"VARIABLE_NAME_INVALID",
			`Variable name '${name}' must contain only letters, numbers, and underscores, and cannot start with a number.`,
			"body",
		);
	}

	return pass();
}

/**
 * Minimum recommended variable name length for clarity.
 */
const MIN_VARIABLE_NAME_LENGTH = 10;

/**
 * Validates variable name length, warning if too short.
 */
export function validateVariableNameLength(name: string): ValidationResult {
	if (name.length < MIN_VARIABLE_NAME_LENGTH) {
		return warn(
			"VARIABLE_NAME_SHORT",
			`Variable name '${name}' is short (${name.length} chars). Consider using a more descriptive name (${MIN_VARIABLE_NAME_LENGTH}+ chars recommended).`,
			"body",
		);
	}
	return pass();
}

/**
 * Validates that variables are not adjacent (works for any variable type).
 */
export function validateNoAdjacentNamedVariables(
	body: string,
): ValidationResult {
	return validateNoAdjacentVariablesWithRegex({
		body,
		regex: ADJACENT_ANY_VARIABLES_REGEX,
	});
}

/**
 * Validates that variables are not at the start or end (works for any variable type).
 */
export const validateNamedVariablePosition = createPositionValidator(
	STARTS_WITH_ANY_VARIABLE_REGEX,
	ENDS_WITH_ANY_VARIABLE_REGEX,
);

/**
 * Extracts all content inside `{{...}}` patterns for validation.
 */
function extractBracketContents(body: string): string[] {
	const matches: string[] = [];
	const regex = /\{\{([^{}]*)\}\}/g;
	let match = regex.exec(body);
	while (match !== null) {
		if (match[1] !== undefined) {
			matches.push(match[1]);
		}
		match = regex.exec(body);
	}
	return matches;
}

/**
 * Composite validation for named variable body.
 * Validates bracket syntax and all variable names.
 */
export function validateNamedVariableBody(body: string): ValidationResult {
	// First check bracket syntax
	const bracketResults = combineValidationResults(
		validateBracketSyntax(body),
		validateNoEmptyBrackets(body),
		validateNoNestedBrackets(body),
	);

	if (!bracketResults.valid) {
		return bracketResults;
	}

	// Extract and validate each variable name
	const contents = extractBracketContents(body);
	const nameValidations: ValidationResult[] = [];
	const lengthWarnings: ValidationResult[] = [];

	for (const content of contents) {
		// Numeric-only variables (like {{1}}) are not allowed - require named variables
		if (NUMERIC_ONLY_REGEX.test(content)) {
			nameValidations.push(
				fail(
					"VARIABLE_NUMERIC_NOT_ALLOWED",
					`Numeric variable '{{${content}}}' is not allowed. Use a descriptive name like '{{customer_name}}'.`,
					"body",
				),
			);
			continue;
		}

		const nameResult = validateVariableName(content);
		nameValidations.push(nameResult);

		if (nameResult.valid) {
			lengthWarnings.push(validateVariableNameLength(content));
		}
	}

	// Check position and adjacency rules
	const positionResults = combineValidationResults(
		validateNoAdjacentNamedVariables(body),
		validateNamedVariablePosition(body),
	);

	return combineValidationResults(
		bracketResults,
		...nameValidations,
		positionResults,
		...lengthWarnings,
	);
}

// ============================================================================
// WARNING VALIDATION RULES (allow with acknowledgment)
// ============================================================================

/**
 * Warn if variable ratio is too high (too many variables relative to body length).
 * Rule: each variable should have at least 10 characters of fixed text.
 */
const MIN_CHARS_PER_VARIABLE = 10;

export function validateVariableRatio(
	body: string,
	variableCount: number,
): ValidationResult {
	if (variableCount === 0) {
		return pass();
	}

	// Remove variables from body to count fixed text
	const fixedText = body.replace(/\{\{\d+\}\}/g, "");
	const fixedCharCount = fixedText.trim().length;
	const recommendedMinChars = variableCount * MIN_CHARS_PER_VARIABLE;

	if (fixedCharCount < recommendedMinChars) {
		return warn(
			"VARIABLE_RATIO_HIGH",
			`Template has ${variableCount} variable(s) but only ${fixedCharCount} characters of fixed text. ` +
				`Consider adding more context (recommended: at least ${recommendedMinChars} characters).`,
			"body",
		);
	}

	return pass();
}

// ============================================================================
// COMPOSITE VALIDATION
// ============================================================================

/**
 * Validates all template body rules.
 */
export function validateTemplateBody(
	body: string,
	variables: TemplateVariable[],
): ValidationResult {
	return combineValidationResults(
		validateBodyNotEmpty(body),
		validateBodyLength(body),
		validateNoMultipleNewlines(body),
		validateVariableSequence(variables),
		validateNoAdjacentVariables(body),
		validateVariablePosition(body),
		validateVariableRatio(body, variables.length),
	);
}

/**
 * Validates a text template.
 */
export function validateTextTemplate(params: {
	friendlyName: string;
	body: string;
	variables: TemplateVariable[];
}): ValidationResult {
	return combineValidationResults(
		validateTemplateName(params.friendlyName),
		validateTemplateBody(params.body, params.variables),
	);
}

/**
 * Validates a call-to-action template.
 */
export function validateCallToActionTemplate(params: {
	friendlyName: string;
	body: string;
	variables: TemplateVariable[];
	buttonCount: number;
}): ValidationResult {
	return combineValidationResults(
		validateTemplateName(params.friendlyName),
		validateTemplateBody(params.body, params.variables),
		validateCallToActionButtonCount(params.buttonCount),
	);
}

/**
 * Validates a quick-reply template.
 */
export function validateQuickReplyTemplate(params: {
	friendlyName: string;
	body: string;
	variables: TemplateVariable[];
	quickReplies: string[];
}): ValidationResult {
	return combineValidationResults(
		validateTemplateName(params.friendlyName),
		validateTemplateBody(params.body, params.variables),
		validateQuickReplyCount(params.quickReplies),
	);
}

/**
 * Validates a card template.
 */
export function validateCardTemplate(params: {
	friendlyName: string;
	body: string;
	variables: TemplateVariable[];
	buttonCount: number;
}): ValidationResult {
	return combineValidationResults(
		validateTemplateName(params.friendlyName),
		validateTemplateBody(params.body, params.variables),
		validateCardButtonCount(params.buttonCount),
	);
}

/**
 * Validates a carousel template.
 */
export function validateCarouselTemplate(params: {
	friendlyName: string;
	body: string;
	variables: TemplateVariable[];
	cardCount: number;
}): ValidationResult {
	return combineValidationResults(
		validateTemplateName(params.friendlyName),
		validateTemplateBody(params.body, params.variables),
		validateCarouselCardCount(params.cardCount),
	);
}

/**
 * Validates a list-picker template.
 */
export function validateListPickerTemplate(params: {
	friendlyName: string;
	body: string;
	variables: TemplateVariable[];
	button: string;
	itemCount: number;
}): ValidationResult {
	return combineValidationResults(
		validateTemplateName(params.friendlyName),
		validateTemplateBody(params.body, params.variables),
		validateListPickerButton(params.button),
		validateListPickerItemCount(params.itemCount),
	);
}

// ============================================================================
// FLOW TEMPLATE VALIDATION
// ============================================================================

/**
 * Flow ID is required for flow templates.
 */
export const validateFlowId = createRequiredValidator(
	"FLOW_ID_EMPTY",
	"Flow ID is required for flow templates.",
	"flow.flowId",
);

/**
 * Flow token is required for flow templates.
 */
export const validateFlowToken = createRequiredValidator(
	"FLOW_TOKEN_EMPTY",
	"Flow token is required for flow templates.",
	"flow.flowToken",
);

/**
 * Button text is required for flow templates.
 */
export const validateFlowButtonText = createRequiredValidator(
	"FLOW_BUTTON_TEXT_EMPTY",
	"Button text is required for flow templates.",
	"flow.buttonText",
);

/**
 * Flow object is required for flow templates.
 */
function validateFlowObjectPresent(
	flow: { flowId: string; flowToken: string; buttonText: string } | undefined,
): ValidationResult {
	if (!flow) {
		return fail(
			"FLOW_OBJECT_MISSING",
			"Flow configuration is required for flow templates.",
			"flow",
		);
	}
	return pass();
}

/**
 * Validates a flow template.
 */
export function validateFlowTemplate(params: {
	friendlyName: string;
	body: string;
	variables: TemplateVariable[];
	flow?: { flowId: string; flowToken: string; buttonText: string };
}): ValidationResult {
	const flowPresent = validateFlowObjectPresent(params.flow);
	if (!flowPresent.valid) {
		return combineValidationResults(
			validateTemplateName(params.friendlyName),
			validateTemplateBody(params.body, params.variables),
			flowPresent,
		);
	}

	return combineValidationResults(
		validateTemplateName(params.friendlyName),
		validateTemplateBody(params.body, params.variables),
		validateFlowId(params.flow?.flowId ?? ""),
		validateFlowToken(params.flow?.flowToken ?? ""),
		validateFlowButtonText(params.flow?.buttonText ?? ""),
	);
}

// ============================================================================
// CATALOG TEMPLATE VALIDATION
// ============================================================================

/**
 * Catalog ID is required for catalog templates.
 */
export const validateCatalogId = createRequiredValidator(
	"CATALOG_ID_EMPTY",
	"Catalog ID is required for catalog templates.",
	"catalogId",
);

/**
 * Validates a catalog template.
 */
export function validateCatalogTemplate(params: {
	friendlyName: string;
	body: string;
	variables: TemplateVariable[];
	catalogId: string;
}): ValidationResult {
	return combineValidationResults(
		validateTemplateName(params.friendlyName),
		validateTemplateBody(params.body, params.variables),
		validateCatalogId(params.catalogId),
	);
}
