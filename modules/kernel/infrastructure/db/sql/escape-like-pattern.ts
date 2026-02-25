/**
 * Escapes SQL LIKE pattern metacharacters in a search string.
 *
 * LIKE patterns treat %, _, and \ as special characters:
 * - % matches any sequence of characters
 * - _ matches any single character
 * - \ is the escape character
 *
 * This function escapes these characters so they are treated as literals,
 * preventing users from injecting wildcards that alter matching behavior.
 */
export function escapeLikePattern(value: string): string {
	return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}
