import { z } from "zod";

/**
 * Schema factory for Drizzle query results that may return either:
 * - A direct array of rows
 * - An object with a `rows` property containing the array
 *
 * Throws ZodError if input doesn't match either shape.
 */
export function queryRowsSchema<T extends z.ZodTypeAny>(itemSchema: T) {
	return z.union([
		z.array(itemSchema),
		z.object({ rows: z.array(itemSchema) }).transform((v) => v.rows),
	]);
}
