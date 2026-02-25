import "server-only";

// In some hot-reloading development environments, this cache might persist longer or shorter than expected.
// This is generally standard for Next.js/
// n.b. "singleton" here means "singleton per module closure".

type AssertSync<T> = T extends Promise<unknown> ? never : T;

function hasOverrides<O>(overrides: O | undefined): overrides is O {
	return (
		overrides !== undefined &&
		overrides !== null &&
		typeof overrides === "object" &&
		Object.keys(overrides).length > 0
	);
}

/**
 * Creates a cached factory that returns a singleton when called without overrides,
 * or a fresh instance when any override is provided.
 *
 * Caching behavior:
 * - No overrides → returns cached singleton (production path)
 * - Any override provided → creates fresh instance (test path)
 *
 * This "any override = no caching" rule ensures test isolation: tests that
 * provide mocks get a fresh instance every time, preventing state leakage
 * between tests.
 */
export function createCachedFactory<T, O>(
	create: (overrides?: O | undefined) => AssertSync<T>,
): (overrides?: O | undefined) => T {
	let cached: T | undefined;

	return (overrides?: O | undefined) => {
		if (hasOverrides(overrides)) {
			return create(overrides);
		}
		if (!cached) {
			cached = create();
		}
		return cached;
	};
}
