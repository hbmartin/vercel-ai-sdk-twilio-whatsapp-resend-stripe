/**
 * Extracts a string message from an unknown error value.
 * Returns the error's message property if it's an Error instance,
 * otherwise stringifies the value.
 */
export function getErrorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
