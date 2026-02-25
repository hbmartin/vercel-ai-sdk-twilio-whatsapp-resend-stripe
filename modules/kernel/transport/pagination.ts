const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 15;

export interface PaginationParams {
	page: number;
	limit: number;
	search?: string | undefined;
}

interface ParsePaginationOptions {
	defaultLimit?: number;
}

/**
 * Parses a positive integer from a string, returning a default if invalid.
 */
function parsePositiveInt(value: string | null, defaultValue: number): number {
	if (!value) {
		return defaultValue;
	}
	const parsed = Number.parseInt(value, 10);
	return Number.isNaN(parsed) || parsed < 1 ? defaultValue : parsed;
}

/**
 * Creates a URLSearchParams-like adapter from a plain object.
 * Useful for adapting Next.js searchParams to parsePaginationParams.
 * Accepts any object and safely handles non-string values at runtime.
 */
export function createParamsAdapter<T extends object>(
	params: T,
): {
	get(key: string): string | null;
} {
	return {
		get: (key: string) => {
			const value = (params as Record<string, unknown>)[key];
			if (typeof value === "string" && value !== "") {
				return value;
			}
			return null;
		},
	};
}

/**
 * Parses page, limit, and search from a URLSearchParams-like object.
 * Handles invalid values (NaN, negative, zero) by returning defaults.
 */
export function parsePaginationParams(
	params: { get(key: string): string | null },
	options?: ParsePaginationOptions,
): PaginationParams {
	const defaultLimit = options?.defaultLimit ?? DEFAULT_LIMIT;
	const searchValue = params.get("search");

	return {
		page: parsePositiveInt(params.get("page"), DEFAULT_PAGE),
		limit: parsePositiveInt(params.get("limit"), defaultLimit),
		search:
			searchValue !== null && searchValue.trim().length > 0
				? searchValue
				: undefined,
	};
}
