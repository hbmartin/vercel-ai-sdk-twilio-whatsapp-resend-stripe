import type { Span } from "@opentelemetry/api";
import { SpanStatusCode } from "@opentelemetry/api";
import {
	createTextUtf8Response,
	TEXT_PLAIN_UTF8_CONTENT_TYPE,
} from "@/modules/kernel/transport/http-response";
import type {
	WhatsAppDirection,
	WhatsAppLogger,
} from "../../application/ports/whatsapp-logger";
import type { WhatsAppWebhookSignatureValidator } from "../../application/ports/whatsapp-webhook-validator";

/**
 * Strips the URL fragment (everything after #) from a URL.
 * URL fragments are never sent to servers in HTTP requests, so signature
 * validation must use the URL without the fragment even if the configured
 * webhook URL includes one (e.g., for Twilio's #rc=N retry configuration).
 */
export function stripFragment(url: string): string {
	return url.split("#")[0] ?? url;
}

/**
 * Result of webhook signature validation.
 */
export type SignatureValidationResult =
	| { success: true }
	| { success: false; response: Response };

/**
 * Event prefix determines the log event names:
 * - "inbound" -> whatsapp.inbound.signature_missing, etc.
 * - "status" -> whatsapp.status.signature_missing, etc.
 * - "debugger" -> whatsapp.debugger.signature_missing, etc.
 */
export type WebhookEventPrefix = "inbound" | "status" | "debugger";

/**
 * Parameters for webhook signature validation.
 */
export interface ValidateWebhookSignatureParams {
	/** The signature from x-twilio-signature header (null if missing) */
	signature: string | null;
	/** The URL to validate against */
	url: string;
	/** The raw form parameters */
	params: Record<string, string>;
	/** Event prefix for log events */
	eventPrefix: WebhookEventPrefix;
	/** Direction for log events */
	direction: WhatsAppDirection;
	/** Optional correlation IDs for logging */
	correlationIds?: {
		messageSid?: string | undefined;
		waId?: string | undefined;
	};
	/** Logger instance */
	logger: WhatsAppLogger;
	/** Signature validator instance */
	signatureValidator: WhatsAppWebhookSignatureValidator;
	/** Optional OpenTelemetry span for tracing */
	span?: Span;
	/** Optional request URL for logging (may differ from validation URL) */
	requestUrl?: string;
}

/**
 * Validates a Twilio webhook signature.
 *
 * This is a shared utility used by both inbound message and status callback handlers
 * to validate webhook signatures consistently.
 *
 * @returns SignatureValidationResult - success or failure with HTTP 403 response
 */
export function validateTwilioWebhookSignature(
	params: ValidateWebhookSignatureParams,
): SignatureValidationResult {
	const {
		signature,
		url,
		params: formParams,
		eventPrefix,
		direction,
		correlationIds,
		logger,
		signatureValidator,
		span,
		requestUrl,
	} = params;

	const logDetails = requestUrl ? { requestUrl } : undefined;

	if (!signature) {
		logger.log("warn", {
			event: `whatsapp.${eventPrefix}.signature_missing`,
			direction,
			messageSid: correlationIds?.messageSid,
			waId: correlationIds?.waId,
			details: logDetails,
		});

		if (span) {
			span.setStatus({
				code: SpanStatusCode.ERROR,
				message: "Missing Twilio signature",
			});
		}

		return {
			success: false,
			response: createTextUtf8Response({
				body: "Forbidden",
				status: 403,
				contentType: TEXT_PLAIN_UTF8_CONTENT_TYPE,
			}),
		};
	}

	// Strip fragment from URL for validation - fragments (e.g., #rc=5) are never
	// sent in HTTP requests, so Twilio computes signatures using the URL without it
	const urlForValidation = stripFragment(url);
	const isValid = signatureValidator.validateSignature({
		signature,
		url: urlForValidation,
		params: formParams,
	});

	if (!isValid) {
		logger.log("warn", {
			event: `whatsapp.${eventPrefix}.signature_invalid`,
			direction,
			messageSid: correlationIds?.messageSid,
			waId: correlationIds?.waId,
			details: logDetails
				? { ...logDetails, webhookUrl: url }
				: { webhookUrl: url },
		});

		if (span) {
			span.setStatus({
				code: SpanStatusCode.ERROR,
				message: "Invalid Twilio signature",
			});
		}

		return {
			success: false,
			response: createTextUtf8Response({
				body: "Forbidden",
				status: 403,
				contentType: TEXT_PLAIN_UTF8_CONTENT_TYPE,
			}),
		};
	}

	logger.log("info", {
		event: `whatsapp.${eventPrefix}.signature_validated`,
		direction,
		messageSid: correlationIds?.messageSid,
		waId: correlationIds?.waId,
	});

	return { success: true };
}

/**
 * Extracts the Twilio signature from a request's headers.
 */
export function extractTwilioSignature(request: Request): string | null {
	return request.headers.get("x-twilio-signature");
}
