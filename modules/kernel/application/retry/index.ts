/**
 * Retry utility with exponential backoff and jitter.
 *
 * Usage:
 * ```typescript
 * const result = await withRetry(
 *   () => someAsyncOperation(),
 *   { maxAttempts: 3, baseDelayMs: 1000 }
 * );
 * ```
 */

import {
	getErrorMessage,
	InternalError,
	ValidationError,
} from "@/modules/kernel/domain";
import { createLogger } from "@/modules/kernel/observability";

export interface RetryConfig {
	/** Maximum number of attempts (including the first). Default: 3 */
	maxAttempts?: number;
	/** Base delay in milliseconds. Default: 1000 */
	baseDelayMs?: number;
	/** Maximum delay in milliseconds. Default: 30000 */
	maxDelayMs?: number;
	/**
	 * Optional function to determine if an error is retryable.
	 * The `attempt` parameter is 0-based (0 on first attempt, 1 on second, etc.).
	 * Default: all errors are retryable.
	 */
	shouldRetry?: (error: unknown, attempt: number) => boolean;
	/** Optional context string for logging */
	context?: string;
}

export interface RetryResult<T> {
	result: T;
	attempts: number;
}

const retryLogger = createLogger("retry");

const DEFAULT_CONFIG: Required<Omit<RetryConfig, "shouldRetry" | "context">> = {
	maxAttempts: 3,
	baseDelayMs: 1000,
	maxDelayMs: 30_000,
};

function normalizeError(error: unknown): Error {
	return error instanceof Error ? error : new Error(String(error));
}

function attachAttemptsToError(error: Error, attempts: number): void {
	try {
		Object.assign(error, { attempts });
	} catch {
		// Silently ignore if error is frozen/non-extensible
	}
}

/**
 * Calculate delay with exponential backoff and jitter.
 * Formula: min(maxDelay, baseDelay * 2^attempt) + random jitter (0-100ms)
 */
function calculateDelay(
	attempt: number,
	baseDelayMs: number,
	maxDelayMs: number,
): number {
	const exponentialDelay = baseDelayMs * 2 ** attempt;
	const cappedDelay = Math.min(maxDelayMs, exponentialDelay);
	const jitter = Math.random() * 100;
	return cappedDelay + jitter;
}

export function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

interface ValidatedRetryConfig {
	maxAttempts: number;
	baseDelayMs: number;
	maxDelayMs: number;
	shouldRetry: (error: unknown, attempt: number) => boolean;
	context: string;
}

function validateRetryConfig(config: RetryConfig): ValidatedRetryConfig {
	const maxAttempts = config.maxAttempts ?? DEFAULT_CONFIG.maxAttempts;
	const baseDelayMs = config.baseDelayMs ?? DEFAULT_CONFIG.baseDelayMs;
	const maxDelayMs = config.maxDelayMs ?? DEFAULT_CONFIG.maxDelayMs;
	const shouldRetry = config.shouldRetry ?? (() => true);
	const context = config.context ?? "operation";

	if (maxAttempts < 1) {
		throw new ValidationError(
			`withRetry: maxAttempts must be at least 1, got ${maxAttempts}`,
			{ fieldErrors: { maxAttempts: ["Must be at least 1"] } },
		);
	}
	if (!(Number.isFinite(maxAttempts) && Number.isInteger(maxAttempts))) {
		throw new ValidationError(
			`withRetry: maxAttempts must be a finite integer, got ${maxAttempts}`,
			{ fieldErrors: { maxAttempts: ["Must be a finite integer"] } },
		);
	}
	if (!Number.isFinite(baseDelayMs)) {
		throw new ValidationError(
			`withRetry: baseDelayMs must be a finite number, got ${baseDelayMs}`,
			{ fieldErrors: { baseDelayMs: ["Must be a finite number"] } },
		);
	}

	if (!Number.isFinite(maxDelayMs)) {
		throw new ValidationError(
			`withRetry: maxDelayMs must be a finite number, got ${maxDelayMs}`,
			{ fieldErrors: { maxDelayMs: ["Must be a finite number"] } },
		);
	}

	if (baseDelayMs < 0) {
		throw new ValidationError(
			`withRetry: baseDelayMs must be non-negative, got ${baseDelayMs}`,
			{ fieldErrors: { baseDelayMs: ["Must be non-negative"] } },
		);
	}

	if (maxDelayMs < baseDelayMs) {
		throw new ValidationError(
			`withRetry: maxDelayMs must be >= baseDelayMs, got maxDelayMs=${maxDelayMs}, baseDelayMs=${baseDelayMs}`,
			{
				fieldErrors: {
					maxDelayMs: ["Must be greater than or equal to baseDelayMs"],
				},
			},
		);
	}

	return { maxAttempts, baseDelayMs, maxDelayMs, shouldRetry, context };
}

function handleLastAttemptFailure(
	normalizedError: Error,
	attempts: number,
	maxAttempts: number,
	context: string,
): void {
	retryLogger.error({
		event: "retry.all_attempts_failed",
		error: normalizedError.message,
		exception: normalizedError,
		details: { attempts, maxAttempts, context },
	});
	attachAttemptsToError(normalizedError, attempts);
}

function handleNonRetryableError(
	normalizedError: Error,
	attempts: number,
	context: string,
): void {
	retryLogger.warn({
		event: "retry.non_retryable_error",
		error: normalizedError.message,
		exception: normalizedError,
		details: { attempts, context },
	});
	attachAttemptsToError(normalizedError, attempts);
}

function logRetryAttempt(
	attempts: number,
	delayMs: number,
	error: unknown,
	context: string,
): void {
	retryLogger.warn({
		event: "retry.attempt_failed",
		error: getErrorMessage(error),
		details: {
			attempts,
			context,
			delayMs: Math.round(delayMs),
		},
	});
}

interface ErrorHandlingResult {
	shouldContinue: boolean;
	normalizedError: Error;
}

async function handleRetryError(
	error: unknown,
	attempt: number,
	config: ValidatedRetryConfig,
): Promise<ErrorHandlingResult> {
	const normalizedError = normalizeError(error);
	const attempts = attempt + 1;
	const isLastAttempt = attempt === config.maxAttempts - 1;

	if (isLastAttempt) {
		handleLastAttemptFailure(
			normalizedError,
			attempts,
			config.maxAttempts,
			config.context,
		);
		return { shouldContinue: false, normalizedError };
	}

	if (!config.shouldRetry(error, attempt)) {
		handleNonRetryableError(normalizedError, attempts, config.context);
		return { shouldContinue: false, normalizedError };
	}

	const delayMs = calculateDelay(
		attempt,
		config.baseDelayMs,
		config.maxDelayMs,
	);
	logRetryAttempt(attempts, delayMs, error, config.context);
	await sleep(delayMs);

	return { shouldContinue: true, normalizedError };
}

/**
 * Execute a function with retry logic and exponential backoff.
 *
 * @throws The last error if all retries are exhausted
 */
export async function withRetry<T>(
	fn: () => Promise<T>,
	config: RetryConfig = {},
): Promise<RetryResult<T>> {
	const validatedConfig = validateRetryConfig(config);

	let lastError: Error | undefined;

	for (let attempt = 0; attempt < validatedConfig.maxAttempts; attempt++) {
		try {
			// biome-ignore lint/performance/noAwaitInLoops: retry pattern requires sequential execution
			const result = await fn();
			if (attempt > 0) {
				retryLogger.info({
					event: "retry.succeeded_after_retry",
					details: { attempts: attempt + 1, context: validatedConfig.context },
				});
			}
			return { result, attempts: attempt + 1 };
		} catch (error) {
			const { shouldContinue, normalizedError } = await handleRetryError(
				error,
				attempt,
				validatedConfig,
			);

			lastError = normalizedError;

			if (!shouldContinue) {
				break;
			}
		}
	}

	throw (
		lastError ??
		new InternalError("withRetry: failed without capturing an error")
	);
}

/**
 * Helper to check if an HTTP status code is retryable.
 * Retryable: 429 (rate limit), 500-599 (server errors)
 * Not retryable: 4xx (client errors except 429)
 */
export function isRetryableHttpStatus(status: number): boolean {
	if (status === 429) {
		return true; // Rate limited
	}
	if (status >= 500 && status < 600) {
		return true; // Server errors
	}
	return false;
}

export function getAttemptsFromError(error: unknown): number | undefined {
	if (!error || typeof error !== "object" || !("attempts" in error)) {
		return;
	}

	const { attempts } = error;

	return typeof attempts === "number" && Number.isFinite(attempts)
		? attempts
		: undefined;
}

export function isNetworkError(error: unknown): boolean {
	if (error instanceof Error) {
		const message = error.message.toLowerCase();
		return (
			message.includes("network") ||
			message.includes("econnrefused") ||
			message.includes("econnreset") ||
			message.includes("etimedout") ||
			message.includes("socket") ||
			message.includes("fetch failed")
		);
	}
	return false;
}
