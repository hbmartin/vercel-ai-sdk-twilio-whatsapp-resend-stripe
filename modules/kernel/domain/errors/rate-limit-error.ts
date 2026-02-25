import { AppError } from "./app-error";

/**
 * Metadata for rate limit exceeded errors.
 * Provides structured access to rate limit state for handling and observability.
 */
export interface RateLimitMetadata {
	/** The rate limit key that was exceeded */
	key: string;
	/** Remaining tokens (typically 0 or negative when exceeded) */
	remaining: number;
	/** Unix timestamp (ms) when the rate limit resets */
	reset: number;
}

/**
 * Domain error for rate limit failures.
 * Enables type-safe access to rate limit metadata and specialized handling.
 */
export class RateLimitExceededError extends AppError {
	readonly metadata: RateLimitMetadata;

	constructor(metadata: RateLimitMetadata) {
		const resetDate = new Date(metadata.reset);
		super({
			code: "rate_limit:exceeded",
			message: `Rate limit exceeded for key: ${metadata.key}. Resets at ${resetDate.toISOString()}`,
			category: "rate_limit",
			details: { ...metadata },
		});
		this.name = "RateLimitExceededError";
		this.metadata = metadata;
	}

	/** Returns the Date when the rate limit resets */
	get resetDate(): Date {
		return new Date(this.metadata.reset);
	}

	/** Milliseconds until the rate limit resets (caller provides current time) */
	getMsUntilReset(now: Date): number {
		return Math.max(0, this.metadata.reset - now.getTime());
	}
}

/**
 * Type guard to check if an error is a RateLimitExceededError.
 */
export function isRateLimitExceededError(
	error: unknown,
): error is RateLimitExceededError {
	return error instanceof RateLimitExceededError;
}
