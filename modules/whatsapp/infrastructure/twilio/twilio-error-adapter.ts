/**
 * Twilio error transformation and classification.
 * Translates Twilio SDK errors into application-level error metadata.
 */
import { RestException } from "twilio";
import {
	isNetworkError,
	isRetryableHttpStatus,
} from "@/modules/kernel/application/retry";
import { AppError } from "@/modules/kernel/domain";
import type { TwilioErrorMetadata } from "../../application/ports/whatsapp-messenger";

/**
 * Error wrapper for unknown Twilio errors during message sending.
 * Used to wrap non-Error values for telemetry recording.
 */
export class TwilioSendError extends AppError {
	constructor(originalValue: unknown) {
		super({
			code: "twilio:send_error",
			message: String(originalValue),
			category: "system",
			cause: originalValue,
		});
		this.name = "TwilioSendError";
	}
}

/**
 * Error wrapper for unknown Twilio errors during typing indicator sending.
 * Used to wrap non-Error values for telemetry recording.
 */
export class TwilioTypingIndicatorError extends AppError {
	constructor(originalValue: unknown) {
		super({
			code: "twilio:typing_indicator_error",
			message: String(originalValue),
			category: "system",
			cause: originalValue,
		});
		this.name = "TwilioTypingIndicatorError";
	}
}

/**
 * Error for failed Twilio media fetch operations.
 * Thrown when fetching media from Twilio returns a non-OK HTTP response
 * or when transport-level errors occur (DNS/TLS/timeout/abort).
 */
export class TwilioMediaFetchError extends AppError {
	constructor(params: {
		url: string;
		status?: number;
		statusText?: string;
		cause?: unknown;
	}) {
		const message =
			params.status !== undefined
				? `Failed to fetch media: ${params.status} ${params.statusText ?? "Unknown"}`
				: `Failed to fetch media: ${String(params.cause)}`;

		super({
			code: "twilio:media_fetch_error",
			message,
			category: "system",
			details: { url: params.url, status: params.status },
			cause: params.cause,
		});
		this.name = "TwilioMediaFetchError";
	}
}

/**
 * Extract structured error metadata from a Twilio RestException.
 *
 * @param error - The caught error (may or may not be a RestException)
 * @returns Error metadata if it's a RestException, undefined otherwise
 */
export function getTwilioErrorMetadata(
	error: unknown,
): TwilioErrorMetadata | undefined {
	if (error instanceof RestException) {
		const detailsValue = error.details;
		const details =
			typeof detailsValue === "object" && detailsValue !== null
				? Object.fromEntries(Object.entries(detailsValue))
				: undefined;

		return {
			status: error.status,
			code: error.code,
			moreInfo: error.moreInfo,
			details,
		};
	}

	return;
}

/**
 * Check if a Twilio error is retryable.
 *
 * Retryable errors:
 * - 429 (rate limit)
 * - 500-599 (server errors)
 * - Network errors (connection reset, timeout, etc.)
 *
 * Non-retryable errors:
 * - 400 (bad request - malformed payload)
 * - 401/403 (authentication/authorization)
 * - 404 (invalid phone number or resource)
 * - Other 4xx client errors
 */
export function isTwilioErrorRetryable(error: unknown): boolean {
	if (isNetworkError(error)) {
		return true;
	}

	if (error instanceof RestException) {
		return isRetryableHttpStatus(error.status);
	}

	// For unknown error types, don't retry
	return false;
}
