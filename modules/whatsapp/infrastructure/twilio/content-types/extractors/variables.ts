import type { TemplateVariable } from "../../../../domain";
import { extractVariables } from "../../../../domain";
import { TwilioTextContentSchema } from "../schemas";

/**
 * Extracts variables with example values from Twilio content.
 */
export function extractVariablesWithExamples(
	types: Record<string, unknown>,
	body: string,
): TemplateVariable[] {
	const baseVariables = extractVariables(body);

	// Try to get example values from twilio/text variables property
	if (types["twilio/text"]) {
		const parsed = TwilioTextContentSchema.safeParse(types["twilio/text"]);
		if (parsed.success && parsed.data.variables) {
			return baseVariables.map((variable) => {
				const exampleValue = parsed.data.variables?.[String(variable.index)];
				return exampleValue ? { ...variable, exampleValue } : variable;
			});
		}
	}

	return baseVariables;
}
