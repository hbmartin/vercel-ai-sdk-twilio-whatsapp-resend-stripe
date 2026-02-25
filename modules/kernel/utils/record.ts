/**
 * Creates a Record from an array of keys and a mapping function.
 * Provides type-safe record creation without broad type assertions at call sites.
 */
export function createRecord<T extends string, U>(
	keys: readonly T[],
	fn: (key: T) => U,
): Record<T, U> {
	return keys.reduce(
		(acc, key) => {
			acc[key] = fn(key);
			return acc;
		},
		{} as Record<T, U>,
	);
}
