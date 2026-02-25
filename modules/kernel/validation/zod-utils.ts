import type { z } from "zod";

/**
 * Safely parses a value with a Zod schema, returning the parsed data or undefined.
 * Useful for optional parsing where validation failure should return undefined
 * rather than throwing an error.
 *
 * @param schema - The Zod schema to validate against
 * @param value - The value to parse
 * @returns The parsed data if valid, undefined otherwise
 *
 * @example
 * const ActionSchema = z.enum(["grant", "revoke"]);
 * const action = parseOptional(ActionSchema, params.action); // "grant" | "revoke" | undefined
 */
export function parseOptional<T>(
	schema: z.ZodType<T>,
	value: unknown,
): T | undefined {
	const result = schema.safeParse(value);
	return result.success ? result.data : undefined;
}
