import { z } from "zod";

/**
 * Email schema that normalizes input by trimming whitespace and converting to lowercase.
 * Use this at transport layer entry points to ensure emails are normalized once at the boundary.
 * Returns a branded NormalizedEmail type.
 */
export const normalizedEmailSchema = z
	.string()
	.transform((val) => val.trim().toLowerCase())
	.pipe(z.email())
	.brand<"NormalizedEmail">();

/**
 * Branded type for normalized (lowercase, trimmed) email addresses.
 * Use this at domain/application boundaries to make illegal states unrepresentable.
 * Derived from normalizedEmailSchema to ensure type consistency.
 */
export type NormalizedEmail = z.infer<typeof normalizedEmailSchema>;
