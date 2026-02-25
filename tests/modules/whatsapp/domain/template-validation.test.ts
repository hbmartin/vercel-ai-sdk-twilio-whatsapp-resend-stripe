import { describe, expect, it } from "vitest";
import {
	combineValidationResults,
	validateBodyLength,
	validateBodyNotEmpty,
	validateBracketSyntax,
	validateCallToActionButtonCount,
	validateCallToActionTemplate,
	validateCardButtonCount,
	validateCardTemplate,
	validateCarouselCardCount,
	validateCarouselTemplate,
	validateCatalogId,
	validateCatalogTemplate,
	validateFlowButtonText,
	validateFlowId,
	validateFlowTemplate,
	validateFlowToken,
	validateListPickerButton,
	validateListPickerItemCount,
	validateListPickerTemplate,
	validateNamedVariableBody,
	validateNamedVariablePosition,
	validateNoAdjacentNamedVariables,
	validateNoAdjacentVariables,
	validateNoEmptyBrackets,
	validateNoMultipleNewlines,
	validateNoNestedBrackets,
	validateQuickReplyCount,
	validateQuickReplyTemplate,
	validateTemplateBody,
	validateTemplateName,
	validateTextTemplate,
	validateVariableName,
	validateVariableNameLength,
	validateVariablePosition,
	validateVariableRatio,
	validateVariableSequence,
} from "@/modules/whatsapp/domain/template-validation";

describe("validateTemplateName", () => {
	it("passes for valid lowercase name", () => {
		const result = validateTemplateName("order_confirmation");
		expect(result.valid).toBe(true);
		expect(result.errors).toHaveLength(0);
	});

	it("passes for name with numbers", () => {
		const result = validateTemplateName("order_v2_update");
		expect(result.valid).toBe(true);
	});

	it("passes for name with underscore version suffix", () => {
		const result = validateTemplateName("order_update_v2");
		expect(result.valid).toBe(true);
	});

	it("passes for single character name", () => {
		const result = validateTemplateName("a");
		expect(result.valid).toBe(true);
	});

	it("fails for empty name", () => {
		const result = validateTemplateName("");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("TEMPLATE_NAME_EMPTY");
	});

	it("fails for whitespace-only name", () => {
		const result = validateTemplateName("   ");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("TEMPLATE_NAME_EMPTY");
	});

	it("fails for uppercase letters", () => {
		const result = validateTemplateName("Order_Confirmation");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("TEMPLATE_NAME_INVALID_CHARS");
	});

	it("fails for spaces", () => {
		const result = validateTemplateName("order confirmation");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("TEMPLATE_NAME_INVALID_CHARS");
	});

	it("fails for hyphens", () => {
		const result = validateTemplateName("order-confirmation");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("TEMPLATE_NAME_INVALID_CHARS");
	});

	it("fails for special characters", () => {
		const result = validateTemplateName("order@confirmation!");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("TEMPLATE_NAME_INVALID_CHARS");
	});

	it("fails for dot in template name", () => {
		const result = validateTemplateName("order_update.v2");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("TEMPLATE_NAME_INVALID_CHARS");
	});

	it("fails for name exceeding 512 characters", () => {
		const result = validateTemplateName("a".repeat(513));
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("TEMPLATE_NAME_TOO_LONG");
	});

	it("passes for name exactly 512 characters", () => {
		const result = validateTemplateName("a".repeat(512));
		expect(result.valid).toBe(true);
	});
});

describe("validateVariableSequence", () => {
	it("passes for empty variables", () => {
		const result = validateVariableSequence([]);
		expect(result.valid).toBe(true);
	});

	it("passes for single variable at index 1", () => {
		const result = validateVariableSequence([{ index: 1 }]);
		expect(result.valid).toBe(true);
	});

	it("passes for sequential variables", () => {
		const result = validateVariableSequence([
			{ index: 1 },
			{ index: 2 },
			{ index: 3 },
		]);
		expect(result.valid).toBe(true);
	});

	it("passes for unordered but sequential variables", () => {
		const result = validateVariableSequence([
			{ index: 3 },
			{ index: 1 },
			{ index: 2 },
		]);
		expect(result.valid).toBe(true);
	});

	it("fails if first variable is not 1", () => {
		const result = validateVariableSequence([{ index: 2 }]);
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("VARIABLE_SEQUENCE_START");
	});

	it("fails for gap in sequence", () => {
		const result = validateVariableSequence([
			{ index: 1 },
			{ index: 3 }, // Missing {{2}}
		]);
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("VARIABLE_SEQUENCE_GAP");
		expect(result.errors[0]?.message).toContain("{{3}}");
		expect(result.errors[0]?.message).toContain("{{2}}");
	});
});

describe("validateNoAdjacentVariables", () => {
	it("passes for body without variables", () => {
		const result = validateNoAdjacentVariables("Hello world!");
		expect(result.valid).toBe(true);
	});

	it("passes for variables with text between", () => {
		const result = validateNoAdjacentVariables("Hello {{1}}, order {{2}}");
		expect(result.valid).toBe(true);
	});

	it("fails for adjacent variables", () => {
		const result = validateNoAdjacentVariables("Hello {{1}}{{2}}!");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("VARIABLES_ADJACENT");
	});

	it("fails for adjacent variables with whitespace", () => {
		const result = validateNoAdjacentVariables("Hello {{1}}  {{2}}!");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("VARIABLES_ADJACENT");
	});

	it("fails for adjacent variables with newline", () => {
		const result = validateNoAdjacentVariables("Hello {{1}}\n{{2}}!");
		expect(result.valid).toBe(false);
	});
});

describe("validateVariablePosition", () => {
	it("passes for variable in middle", () => {
		const result = validateVariablePosition("Hello {{1}} friend!");
		expect(result.valid).toBe(true);
	});

	it("passes for body without variables", () => {
		const result = validateVariablePosition("Hello world!");
		expect(result.valid).toBe(true);
	});

	it("fails for variable at start", () => {
		const result = validateVariablePosition("{{1}} is your order number.");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("VARIABLE_AT_START");
	});

	it("fails for variable at start with leading whitespace", () => {
		const result = validateVariablePosition("   {{1}} is your order.");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("VARIABLE_AT_START");
	});

	it("fails for variable at end", () => {
		const result = validateVariablePosition("Your order number is {{1}}");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("VARIABLE_AT_END");
	});

	it("fails for variable at end with trailing whitespace", () => {
		const result = validateVariablePosition("Your order is {{1}}   ");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("VARIABLE_AT_END");
	});

	it("returns both errors when variable at start and end", () => {
		const result = validateVariablePosition("{{1}}");
		expect(result.valid).toBe(false);
		expect(result.errors).toHaveLength(2);
		expect(result.errors.map((e) => e.code)).toContain("VARIABLE_AT_START");
		expect(result.errors.map((e) => e.code)).toContain("VARIABLE_AT_END");
	});
});

describe("validateNoMultipleNewlines", () => {
	it("passes for single newlines", () => {
		const result = validateNoMultipleNewlines("Line 1\nLine 2\nLine 3");
		expect(result.valid).toBe(true);
	});

	it("passes for double newline (one blank line)", () => {
		const result = validateNoMultipleNewlines("Line 1\n\nLine 2");
		expect(result.valid).toBe(true);
	});

	it("fails for triple newline (two blank lines)", () => {
		const result = validateNoMultipleNewlines("Line 1\n\n\nLine 2");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("MULTIPLE_NEWLINES");
	});

	it("fails for many consecutive newlines", () => {
		const result = validateNoMultipleNewlines("Line 1\n\n\n\n\nLine 2");
		expect(result.valid).toBe(false);
	});

	it("passes for text without newlines", () => {
		const result = validateNoMultipleNewlines("Hello world");
		expect(result.valid).toBe(true);
	});
});

describe("validateBodyNotEmpty", () => {
	it("passes for non-empty body", () => {
		const result = validateBodyNotEmpty("Hello!");
		expect(result.valid).toBe(true);
	});

	it("fails for empty string", () => {
		const result = validateBodyNotEmpty("");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("BODY_EMPTY");
	});

	it("fails for whitespace-only body", () => {
		const result = validateBodyNotEmpty("   \t\n  ");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("BODY_EMPTY");
	});
});

describe("validateBodyLength", () => {
	it("passes for body under 1024 characters", () => {
		const result = validateBodyLength("Hello world!");
		expect(result.valid).toBe(true);
	});

	it("passes for body exactly 1024 characters", () => {
		const result = validateBodyLength("a".repeat(1024));
		expect(result.valid).toBe(true);
	});

	it("fails for body over 1024 characters", () => {
		const result = validateBodyLength("a".repeat(1025));
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("BODY_TOO_LONG");
		expect(result.errors[0]?.message).toContain("1025");
	});
});

describe("validateQuickReplyCount", () => {
	it("passes for 1 quick reply", () => {
		const result = validateQuickReplyCount(["Yes"]);
		expect(result.valid).toBe(true);
	});

	it("passes for 3 quick replies", () => {
		const result = validateQuickReplyCount(["Yes", "No", "Maybe"]);
		expect(result.valid).toBe(true);
	});

	it("fails for empty quick replies", () => {
		const result = validateQuickReplyCount([]);
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("QUICK_REPLY_EMPTY");
	});

	it("fails for more than 3 quick replies", () => {
		const result = validateQuickReplyCount(["A", "B", "C", "D"]);
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("QUICK_REPLY_TOO_MANY");
	});
});

describe("validateCallToActionButtonCount", () => {
	it("passes for 1 button", () => {
		const result = validateCallToActionButtonCount(1);
		expect(result.valid).toBe(true);
	});

	it("passes for 2 buttons", () => {
		const result = validateCallToActionButtonCount(2);
		expect(result.valid).toBe(true);
	});

	it("fails for 0 buttons", () => {
		const result = validateCallToActionButtonCount(0);
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("CTA_BUTTONS_EMPTY");
	});

	it("fails for more than 2 buttons", () => {
		const result = validateCallToActionButtonCount(3);
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("CTA_BUTTONS_TOO_MANY");
	});
});

describe("validateCardButtonCount", () => {
	it("passes for 0 buttons", () => {
		const result = validateCardButtonCount(0);
		expect(result.valid).toBe(true);
	});

	it("passes for 3 buttons", () => {
		const result = validateCardButtonCount(3);
		expect(result.valid).toBe(true);
	});

	it("fails for more than 3 buttons", () => {
		const result = validateCardButtonCount(4);
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("CARD_BUTTONS_TOO_MANY");
	});
});

describe("validateCarouselCardCount", () => {
	it("passes for 2 cards", () => {
		const result = validateCarouselCardCount(2);
		expect(result.valid).toBe(true);
	});

	it("passes for 10 cards", () => {
		const result = validateCarouselCardCount(10);
		expect(result.valid).toBe(true);
	});

	it("fails for less than 2 cards", () => {
		const result = validateCarouselCardCount(1);
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("CAROUSEL_CARDS_TOO_FEW");
	});

	it("fails for more than 10 cards", () => {
		const result = validateCarouselCardCount(11);
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("CAROUSEL_CARDS_TOO_MANY");
	});

	it("fails for 0 cards", () => {
		const result = validateCarouselCardCount(0);
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("CAROUSEL_CARDS_TOO_FEW");
	});
});

describe("validateListPickerItemCount", () => {
	it("passes for 1 item", () => {
		const result = validateListPickerItemCount(1);
		expect(result.valid).toBe(true);
	});

	it("passes for 10 items", () => {
		const result = validateListPickerItemCount(10);
		expect(result.valid).toBe(true);
	});

	it("fails for 0 items", () => {
		const result = validateListPickerItemCount(0);
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("LIST_PICKER_ITEMS_EMPTY");
	});

	it("fails for more than 10 items", () => {
		const result = validateListPickerItemCount(11);
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("LIST_PICKER_ITEMS_TOO_MANY");
	});
});

describe("validateListPickerButton", () => {
	it("passes for valid button text", () => {
		const result = validateListPickerButton("Select an option");
		expect(result.valid).toBe(true);
	});

	it("fails for empty button text", () => {
		const result = validateListPickerButton("");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("LIST_PICKER_BUTTON_EMPTY");
	});

	it("fails for whitespace-only button text", () => {
		const result = validateListPickerButton("   ");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("LIST_PICKER_BUTTON_EMPTY");
	});
});

describe("validateVariableRatio", () => {
	it("passes for no variables", () => {
		const result = validateVariableRatio("Hello world!", 0);
		expect(result.valid).toBe(true);
		expect(result.warnings).toHaveLength(0);
	});

	it("passes for good ratio (10+ chars per variable)", () => {
		const result = validateVariableRatio("Hello there {{1}}, welcome!", 1);
		expect(result.valid).toBe(true);
		expect(result.warnings).toHaveLength(0);
	});

	it("warns for high variable ratio", () => {
		const result = validateVariableRatio("Hi {{1}}!", 1); // Only 3 fixed chars
		expect(result.valid).toBe(true); // Warning doesn't fail validation
		expect(result.warnings).toHaveLength(1);
		expect(result.warnings[0]?.code).toBe("VARIABLE_RATIO_HIGH");
	});

	it("warns for multiple variables with low fixed text", () => {
		const result = validateVariableRatio("{{1}} {{2}} {{3}}!", 3);
		expect(result.valid).toBe(true);
		expect(result.warnings).toHaveLength(1);
		expect(result.warnings[0]?.message).toContain("3 variable(s)");
	});
});

describe("combineValidationResults", () => {
	it("combines multiple passing results", () => {
		const result = combineValidationResults(
			{ valid: true, errors: [], warnings: [] },
			{ valid: true, errors: [], warnings: [] },
		);
		expect(result.valid).toBe(true);
		expect(result.errors).toHaveLength(0);
	});

	it("fails if any result has errors", () => {
		const result = combineValidationResults(
			{ valid: true, errors: [], warnings: [] },
			{
				valid: false,
				errors: [{ severity: "error", code: "TEST", message: "Error" }],
				warnings: [],
			},
		);
		expect(result.valid).toBe(false);
		expect(result.errors).toHaveLength(1);
	});

	it("combines all errors from multiple failures", () => {
		const result = combineValidationResults(
			{
				valid: false,
				errors: [{ severity: "error", code: "A", message: "Error A" }],
				warnings: [],
			},
			{
				valid: false,
				errors: [{ severity: "error", code: "B", message: "Error B" }],
				warnings: [],
			},
		);
		expect(result.valid).toBe(false);
		expect(result.errors).toHaveLength(2);
	});

	it("combines warnings from all results", () => {
		const result = combineValidationResults(
			{
				valid: true,
				errors: [],
				warnings: [{ severity: "warning", code: "W1", message: "Warn 1" }],
			},
			{
				valid: true,
				errors: [],
				warnings: [{ severity: "warning", code: "W2", message: "Warn 2" }],
			},
		);
		expect(result.valid).toBe(true);
		expect(result.warnings).toHaveLength(2);
	});
});

describe("validateTemplateBody", () => {
	it("passes for valid body", () => {
		const result = validateTemplateBody("Hello {{1}}, your order is ready.", [
			{ index: 1 },
		]);
		expect(result.valid).toBe(true);
	});

	it("fails for empty body", () => {
		const result = validateTemplateBody("", []);
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.code === "BODY_EMPTY")).toBe(true);
	});

	it("collects multiple body errors", () => {
		// Body that is too long and has multiple newlines
		const longBody = `${"a".repeat(1025)}\n\n\nb`;
		const result = validateTemplateBody(longBody, []);
		expect(result.valid).toBe(false);
		expect(result.errors.length).toBeGreaterThan(1);
	});
});

describe("validateTextTemplate", () => {
	it("passes for valid text template", () => {
		const result = validateTextTemplate({
			friendlyName: "order_update",
			body: "Hello {{1}}, your order is confirmed.",
			variables: [{ index: 1 }],
		});
		expect(result.valid).toBe(true);
	});

	it("fails for invalid name", () => {
		const result = validateTextTemplate({
			friendlyName: "Order Update",
			body: "Hello friend!",
			variables: [],
		});
		expect(result.valid).toBe(false);
	});

	it("fails for invalid body", () => {
		const result = validateTextTemplate({
			friendlyName: "test_template",
			body: "",
			variables: [],
		});
		expect(result.valid).toBe(false);
	});

	it("returns warnings for variable ratio", () => {
		const result = validateTextTemplate({
			friendlyName: "test",
			body: "Hi {{1}}!",
			variables: [{ index: 1 }],
		});
		expect(result.valid).toBe(true);
		expect(result.warnings.length).toBeGreaterThan(0);
	});
});

// ============================================================================
// Named Variable Validation Tests
// ============================================================================

describe("validateBracketSyntax", () => {
	it("passes for valid body with named variables", () => {
		const result = validateBracketSyntax(
			"Hello {{customer_name}}, your order is ready.",
		);
		expect(result.valid).toBe(true);
	});

	it("passes for body without variables", () => {
		const result = validateBracketSyntax("Hello world!");
		expect(result.valid).toBe(true);
	});

	it("passes for multiple valid variables", () => {
		const result = validateBracketSyntax(
			"Hello {{name}}, order {{number}} ready.",
		);
		expect(result.valid).toBe(true);
	});

	it("fails for single opening brace", () => {
		const result = validateBracketSyntax("Hello {world}!");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("BRACKET_SINGLE_OPEN");
	});

	it("fails for single closing brace", () => {
		const result = validateBracketSyntax("Hello world}!");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("BRACKET_SINGLE_CLOSE");
	});

	it("fails for unclosed opening bracket", () => {
		const result = validateBracketSyntax("Hello {{name world!");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("BRACKET_UNCLOSED_OPEN");
	});

	it("fails for unmatched closing bracket", () => {
		const result = validateBracketSyntax("Hello }} world!");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("BRACKET_UNCLOSED_CLOSE");
	});
});

describe("validateNoEmptyBrackets", () => {
	it("passes for body with named variables", () => {
		const result = validateNoEmptyBrackets("Hello {{name}}!");
		expect(result.valid).toBe(true);
	});

	it("fails for empty brackets", () => {
		const result = validateNoEmptyBrackets("Hello {{}}!");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("BRACKET_EMPTY");
	});

	it("fails for whitespace-only brackets", () => {
		const result = validateNoEmptyBrackets("Hello {{  }}!");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("BRACKET_EMPTY");
	});
});

describe("validateNoNestedBrackets", () => {
	it("passes for normal brackets", () => {
		const result = validateNoNestedBrackets("Hello {{name}}!");
		expect(result.valid).toBe(true);
	});

	it("fails for triple opening braces", () => {
		const result = validateNoNestedBrackets("Hello {{{name}}}!");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("BRACKET_NESTED");
	});

	it("fails for quad brackets", () => {
		const result = validateNoNestedBrackets("Hello {{{{name}}}}!");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("BRACKET_NESTED");
	});
});

describe("validateVariableName", () => {
	it("passes for valid name", () => {
		const result = validateVariableName("customer_name");
		expect(result.valid).toBe(true);
	});

	it("passes for name with numbers at end", () => {
		const result = validateVariableName("order_v2");
		expect(result.valid).toBe(true);
	});

	it("passes for underscore prefix", () => {
		const result = validateVariableName("_private");
		expect(result.valid).toBe(true);
	});

	it("fails for empty name", () => {
		const result = validateVariableName("");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("VARIABLE_NAME_EMPTY");
	});

	it("fails for name starting with number", () => {
		const result = validateVariableName("1customer");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("VARIABLE_NAME_STARTS_WITH_NUMBER");
	});

	it("fails for name with invalid characters", () => {
		const result = validateVariableName("customer-name");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("VARIABLE_NAME_INVALID");
	});

	it("fails for name with spaces", () => {
		const result = validateVariableName("customer name");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("VARIABLE_NAME_INVALID");
	});
});

describe("validateVariableNameLength", () => {
	it("passes for name 10+ characters", () => {
		const result = validateVariableNameLength("customer_name");
		expect(result.valid).toBe(true);
		expect(result.warnings).toHaveLength(0);
	});

	it("warns for short name", () => {
		const result = validateVariableNameLength("name");
		expect(result.valid).toBe(true);
		expect(result.warnings).toHaveLength(1);
		expect(result.warnings[0]?.code).toBe("VARIABLE_NAME_SHORT");
	});

	it("warns for single character name", () => {
		const result = validateVariableNameLength("x");
		expect(result.valid).toBe(true);
		expect(result.warnings).toHaveLength(1);
	});
});

describe("validateNoAdjacentNamedVariables", () => {
	it("passes for variables with text between", () => {
		const result = validateNoAdjacentNamedVariables(
			"Hello {{first_name}} is {{last_name}}",
		);
		expect(result.valid).toBe(true);
	});

	it("fails for adjacent variables", () => {
		const result = validateNoAdjacentNamedVariables("Hello {{first}}{{last}}!");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("VARIABLES_ADJACENT");
	});

	it("fails for adjacent variables with whitespace", () => {
		const result = validateNoAdjacentNamedVariables(
			"Hello {{first}}  {{last}}!",
		);
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("VARIABLES_ADJACENT");
	});

	it("fails for adjacent numeric variables", () => {
		const result = validateNoAdjacentNamedVariables("Hello {{1}}{{2}}!");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("VARIABLES_ADJACENT");
	});
});

describe("validateNamedVariablePosition", () => {
	it("passes for variable in middle", () => {
		const result = validateNamedVariablePosition(
			"Hello {{customer_name}} friend!",
		);
		expect(result.valid).toBe(true);
	});

	it("fails for variable at start", () => {
		const result = validateNamedVariablePosition(
			"{{customer_name}} is your name.",
		);
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("VARIABLE_AT_START");
	});

	it("fails for variable at end", () => {
		const result = validateNamedVariablePosition(
			"Your name is {{customer_name}}",
		);
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("VARIABLE_AT_END");
	});

	it("fails for variable at end with trailing whitespace", () => {
		const result = validateNamedVariablePosition(
			"Your name is {{customer_name}} ",
		);
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("VARIABLE_AT_END");
	});

	it("returns both errors when variable at start and end", () => {
		const result = validateNamedVariablePosition("{{customer_name}}");
		expect(result.valid).toBe(false);
		expect(result.errors).toHaveLength(2);
		expect(result.errors.map((e) => e.code)).toContain("VARIABLE_AT_START");
		expect(result.errors.map((e) => e.code)).toContain("VARIABLE_AT_END");
	});

	it("fails for numeric variable at start", () => {
		const result = validateNamedVariablePosition("{{1}} is your number.");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("VARIABLE_AT_START");
	});

	it("fails for numeric variable at end", () => {
		const result = validateNamedVariablePosition("Your number is {{1}}");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("VARIABLE_AT_END");
	});
});

describe("validateNamedVariableBody", () => {
	it("passes for valid body with named variables", () => {
		const result = validateNamedVariableBody(
			"Hello {{customer_name}}, your order is ready.",
		);
		expect(result.valid).toBe(true);
	});

	it("passes for body without variables", () => {
		const result = validateNamedVariableBody("Hello world!");
		expect(result.valid).toBe(true);
	});

	it("fails for empty brackets", () => {
		const result = validateNamedVariableBody("Hello {{}}!");
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.code === "BRACKET_EMPTY")).toBe(true);
	});

	it("fails for variable starting with number", () => {
		const result = validateNamedVariableBody("Hello {{1name}}!");
		expect(result.valid).toBe(false);
		expect(
			result.errors.some((e) => e.code === "VARIABLE_NAME_STARTS_WITH_NUMBER"),
		).toBe(true);
	});

	it("fails for single brace", () => {
		const result = validateNamedVariableBody("Hello {name}!");
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.code === "BRACKET_SINGLE_OPEN")).toBe(
			true,
		);
	});

	it("fails for adjacent variables", () => {
		const result = validateNamedVariableBody("Hello {{first}}{{last}}!");
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.code === "VARIABLES_ADJACENT")).toBe(
			true,
		);
	});

	it("fails for variable at start", () => {
		const result = validateNamedVariableBody("{{name}} is your name.");
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.code === "VARIABLE_AT_START")).toBe(
			true,
		);
	});

	it("fails for numeric-only variable", () => {
		const result = validateNamedVariableBody("Hello {{1}}, welcome!");
		expect(result.valid).toBe(false);
		expect(
			result.errors.some((e) => e.code === "VARIABLE_NUMERIC_NOT_ALLOWED"),
		).toBe(true);
	});

	it("fails for numeric variable at start", () => {
		const result = validateNamedVariableBody("{{1}} is your number.");
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.code === "VARIABLE_AT_START")).toBe(
			true,
		);
	});

	it("warns for short variable names", () => {
		const result = validateNamedVariableBody("Hello {{abc}}, welcome!");
		expect(result.valid).toBe(true);
		expect(result.warnings.some((w) => w.code === "VARIABLE_NAME_SHORT")).toBe(
			true,
		);
	});
});

// ============================================================================
// Flow Template Validation Tests
// ============================================================================

describe("validateFlowId", () => {
	it("passes for valid flow ID", () => {
		const result = validateFlowId("flow_12345");
		expect(result.valid).toBe(true);
	});

	it("fails for empty flow ID", () => {
		const result = validateFlowId("");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("FLOW_ID_EMPTY");
	});

	it("fails for whitespace-only flow ID", () => {
		const result = validateFlowId("   ");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("FLOW_ID_EMPTY");
	});
});

describe("validateFlowToken", () => {
	it("passes for valid flow token", () => {
		const result = validateFlowToken("token_abc123");
		expect(result.valid).toBe(true);
	});

	it("fails for empty flow token", () => {
		const result = validateFlowToken("");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("FLOW_TOKEN_EMPTY");
	});

	it("fails for whitespace-only flow token", () => {
		const result = validateFlowToken("   ");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("FLOW_TOKEN_EMPTY");
	});
});

describe("validateFlowButtonText", () => {
	it("passes for valid button text", () => {
		const result = validateFlowButtonText("Start Flow");
		expect(result.valid).toBe(true);
	});

	it("fails for empty button text", () => {
		const result = validateFlowButtonText("");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("FLOW_BUTTON_TEXT_EMPTY");
	});

	it("fails for whitespace-only button text", () => {
		const result = validateFlowButtonText("   ");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("FLOW_BUTTON_TEXT_EMPTY");
	});
});

describe("validateFlowTemplate", () => {
	it("passes for valid flow template", () => {
		const result = validateFlowTemplate({
			friendlyName: "survey_flow",
			body: "Complete our {{1}} survey today!",
			variables: [{ index: 1 }],
			flow: {
				flowId: "flow_12345",
				flowToken: "token_abc",
				buttonText: "Start Survey",
			},
		});
		expect(result.valid).toBe(true);
	});

	it("fails when flow object is missing", () => {
		const result = validateFlowTemplate({
			friendlyName: "survey_flow",
			body: "Complete our {{1}} survey today!",
			variables: [{ index: 1 }],
		});
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.code === "FLOW_OBJECT_MISSING")).toBe(
			true,
		);
	});

	it("fails for empty flowId", () => {
		const result = validateFlowTemplate({
			friendlyName: "survey_flow",
			body: "Complete our {{1}} survey today!",
			variables: [{ index: 1 }],
			flow: {
				flowId: "",
				flowToken: "token_abc",
				buttonText: "Start Survey",
			},
		});
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.code === "FLOW_ID_EMPTY")).toBe(true);
	});

	it("fails for empty flowToken", () => {
		const result = validateFlowTemplate({
			friendlyName: "survey_flow",
			body: "Complete our {{1}} survey today!",
			variables: [{ index: 1 }],
			flow: {
				flowId: "flow_12345",
				flowToken: "",
				buttonText: "Start Survey",
			},
		});
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.code === "FLOW_TOKEN_EMPTY")).toBe(true);
	});

	it("fails for empty buttonText", () => {
		const result = validateFlowTemplate({
			friendlyName: "survey_flow",
			body: "Complete our {{1}} survey today!",
			variables: [{ index: 1 }],
			flow: {
				flowId: "flow_12345",
				flowToken: "token_abc",
				buttonText: "",
			},
		});
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.code === "FLOW_BUTTON_TEXT_EMPTY")).toBe(
			true,
		);
	});

	it("combines errors from name, body, and flow validation", () => {
		const result = validateFlowTemplate({
			friendlyName: "Invalid Name",
			body: "",
			variables: [],
			flow: {
				flowId: "",
				flowToken: "",
				buttonText: "",
			},
		});
		expect(result.valid).toBe(false);
		expect(result.errors.length).toBeGreaterThan(1);
		expect(
			result.errors.some((e) => e.code === "TEMPLATE_NAME_INVALID_CHARS"),
		).toBe(true);
		expect(result.errors.some((e) => e.code === "BODY_EMPTY")).toBe(true);
	});
});

// ============================================================================
// Catalog Template Validation Tests
// ============================================================================

describe("validateCatalogId", () => {
	it("passes for valid catalog ID", () => {
		const result = validateCatalogId("catalog_12345");
		expect(result.valid).toBe(true);
	});

	it("fails for empty catalog ID", () => {
		const result = validateCatalogId("");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("CATALOG_ID_EMPTY");
	});

	it("fails for whitespace-only catalog ID", () => {
		const result = validateCatalogId("   ");
		expect(result.valid).toBe(false);
		expect(result.errors[0]?.code).toBe("CATALOG_ID_EMPTY");
	});
});

describe("validateCatalogTemplate", () => {
	it("passes for valid catalog template", () => {
		const result = validateCatalogTemplate({
			friendlyName: "product_catalog",
			body: "Check out our {{1}} products below!",
			variables: [{ index: 1 }],
			catalogId: "catalog_12345",
		});
		expect(result.valid).toBe(true);
	});

	it("fails for empty catalogId", () => {
		const result = validateCatalogTemplate({
			friendlyName: "product_catalog",
			body: "Check out our {{1}} products below!",
			variables: [{ index: 1 }],
			catalogId: "",
		});
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.code === "CATALOG_ID_EMPTY")).toBe(true);
	});

	it("combines errors from name, body, and catalog validation", () => {
		const result = validateCatalogTemplate({
			friendlyName: "Invalid Name",
			body: "",
			variables: [],
			catalogId: "",
		});
		expect(result.valid).toBe(false);
		expect(result.errors.length).toBeGreaterThan(1);
		expect(
			result.errors.some((e) => e.code === "TEMPLATE_NAME_INVALID_CHARS"),
		).toBe(true);
		expect(result.errors.some((e) => e.code === "BODY_EMPTY")).toBe(true);
		expect(result.errors.some((e) => e.code === "CATALOG_ID_EMPTY")).toBe(true);
	});

	it("validates body rules like other templates", () => {
		const result = validateCatalogTemplate({
			friendlyName: "product_catalog",
			body: "{{1}}",
			variables: [{ index: 1 }],
			catalogId: "catalog_12345",
		});
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.code === "VARIABLE_AT_START")).toBe(
			true,
		);
		expect(result.errors.some((e) => e.code === "VARIABLE_AT_END")).toBe(true);
	});
});

// ============================================================================
// List Picker Template Validation Tests
// ============================================================================

describe("validateListPickerTemplate", () => {
	it("passes for valid list-picker template", () => {
		const result = validateListPickerTemplate({
			friendlyName: "product_selector",
			body: "Choose a {{1}} product below!",
			variables: [{ index: 1 }],
			button: "Select",
			itemCount: 3,
		});
		expect(result.valid).toBe(true);
	});

	it("fails for empty button", () => {
		const result = validateListPickerTemplate({
			friendlyName: "product_selector",
			body: "Choose a {{1}} product below!",
			variables: [{ index: 1 }],
			button: "",
			itemCount: 3,
		});
		expect(result.valid).toBe(false);
		expect(
			result.errors.some((e) => e.code === "LIST_PICKER_BUTTON_EMPTY"),
		).toBe(true);
	});

	it("fails for too many items", () => {
		const result = validateListPickerTemplate({
			friendlyName: "product_selector",
			body: "Choose a {{1}} product below!",
			variables: [{ index: 1 }],
			button: "Select",
			itemCount: 11,
		});
		expect(result.valid).toBe(false);
		expect(
			result.errors.some((e) => e.code === "LIST_PICKER_ITEMS_TOO_MANY"),
		).toBe(true);
	});

	it("fails for zero items", () => {
		const result = validateListPickerTemplate({
			friendlyName: "product_selector",
			body: "Choose a {{1}} product below!",
			variables: [{ index: 1 }],
			button: "Select",
			itemCount: 0,
		});
		expect(result.valid).toBe(false);
		expect(
			result.errors.some((e) => e.code === "LIST_PICKER_ITEMS_EMPTY"),
		).toBe(true);
	});
});

// ============================================================================
// Quick Reply Template Validation Tests
// ============================================================================

describe("validateQuickReplyTemplate", () => {
	it("passes for valid quick-reply template", () => {
		const result = validateQuickReplyTemplate({
			friendlyName: "survey_response",
			body: "Rate our {{1}} service!",
			variables: [{ index: 1 }],
			quickReplies: ["Good", "Average", "Poor"],
		});
		expect(result.valid).toBe(true);
	});

	it("fails for too many quick replies", () => {
		const result = validateQuickReplyTemplate({
			friendlyName: "survey_response",
			body: "Rate our {{1}} service!",
			variables: [{ index: 1 }],
			quickReplies: ["A", "B", "C", "D"],
		});
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.code === "QUICK_REPLY_TOO_MANY")).toBe(
			true,
		);
	});

	it("fails for empty quick replies", () => {
		const result = validateQuickReplyTemplate({
			friendlyName: "survey_response",
			body: "Rate our {{1}} service!",
			variables: [{ index: 1 }],
			quickReplies: [],
		});
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.code === "QUICK_REPLY_EMPTY")).toBe(
			true,
		);
	});
});

// ============================================================================
// Call To Action Template Validation Tests
// ============================================================================

describe("validateCallToActionTemplate", () => {
	it("passes for valid call-to-action template", () => {
		const result = validateCallToActionTemplate({
			friendlyName: "order_action",
			body: "Track your {{1}} order now!",
			variables: [{ index: 1 }],
			buttonCount: 2,
		});
		expect(result.valid).toBe(true);
	});

	it("fails for too many buttons", () => {
		const result = validateCallToActionTemplate({
			friendlyName: "order_action",
			body: "Track your {{1}} order now!",
			variables: [{ index: 1 }],
			buttonCount: 3,
		});
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.code === "CTA_BUTTONS_TOO_MANY")).toBe(
			true,
		);
	});

	it("fails for zero buttons", () => {
		const result = validateCallToActionTemplate({
			friendlyName: "order_action",
			body: "Track your {{1}} order now!",
			variables: [{ index: 1 }],
			buttonCount: 0,
		});
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.code === "CTA_BUTTONS_EMPTY")).toBe(
			true,
		);
	});
});

// ============================================================================
// Card Template Validation Tests
// ============================================================================

describe("validateCardTemplate", () => {
	it("passes for valid card template", () => {
		const result = validateCardTemplate({
			friendlyName: "product_card",
			body: "Check out {{1}} today!",
			variables: [{ index: 1 }],
			buttonCount: 2,
		});
		expect(result.valid).toBe(true);
	});

	it("passes for card with zero buttons", () => {
		const result = validateCardTemplate({
			friendlyName: "product_card",
			body: "Check out {{1}} today!",
			variables: [{ index: 1 }],
			buttonCount: 0,
		});
		expect(result.valid).toBe(true);
	});

	it("fails for too many buttons", () => {
		const result = validateCardTemplate({
			friendlyName: "product_card",
			body: "Check out {{1}} today!",
			variables: [{ index: 1 }],
			buttonCount: 4,
		});
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.code === "CARD_BUTTONS_TOO_MANY")).toBe(
			true,
		);
	});
});

// ============================================================================
// Carousel Template Validation Tests
// ============================================================================

describe("validateCarouselTemplate", () => {
	it("passes for valid carousel template", () => {
		const result = validateCarouselTemplate({
			friendlyName: "product_carousel",
			body: "Browse our {{1}} collection!",
			variables: [{ index: 1 }],
			cardCount: 5,
		});
		expect(result.valid).toBe(true);
	});

	it("fails for too few cards", () => {
		const result = validateCarouselTemplate({
			friendlyName: "product_carousel",
			body: "Browse our {{1}} collection!",
			variables: [{ index: 1 }],
			cardCount: 1,
		});
		expect(result.valid).toBe(false);
		expect(result.errors.some((e) => e.code === "CAROUSEL_CARDS_TOO_FEW")).toBe(
			true,
		);
	});

	it("fails for too many cards", () => {
		const result = validateCarouselTemplate({
			friendlyName: "product_carousel",
			body: "Browse our {{1}} collection!",
			variables: [{ index: 1 }],
			cardCount: 11,
		});
		expect(result.valid).toBe(false);
		expect(
			result.errors.some((e) => e.code === "CAROUSEL_CARDS_TOO_MANY"),
		).toBe(true);
	});
});
