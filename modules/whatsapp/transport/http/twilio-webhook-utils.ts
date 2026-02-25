import { type Span, SpanStatusCode } from "@opentelemetry/api";
import {
	createTextUtf8Response,
	TEXT_PLAIN_UTF8_CONTENT_TYPE,
} from "@/modules/kernel/transport/http-response";
import type { WhatsAppLogger } from "../../application/ports/whatsapp-logger";
import type { WhatsAppWebhookSignatureValidator } from "../../application/ports/whatsapp-webhook-validator";
import {
	extractTwilioSignature,
	validateTwilioWebhookSignature,
	type WebhookEventPrefix,
} from "./validate-webhook-signature";

/**
 * Parse form data from a Request into a Record<string, string>.
 * Only includes string values, filtering out File entries.
 */
export async function parseFormData(
	request: Request,
): Promise<Record<string, string>> {
	const formData = await request.formData();
	const rawParams: Record<string, string> = {};
	for (const [key, value] of formData.entries()) {
		if (typeof value === "string") {
			rawParams[key] = value;
		}
	}
	return rawParams;
}

export type WebhookValidationResult =
	| { success: true; rawParams: Record<string, string> }
	| { success: false; response: Response };

export interface ValidateWebhookRequestParams {
	request: Request;
	requestUrl: string;
	eventPrefix: WebhookEventPrefix;
	logger: WhatsAppLogger;
	signatureValidator: WhatsAppWebhookSignatureValidator;
	span: Span;
}

/**
 * Validate a Twilio webhook request by parsing form data and validating the signature.
 * Returns either the parsed parameters or an error Response.
 */
export async function validateWebhookRequest(
	params: ValidateWebhookRequestParams,
): Promise<WebhookValidationResult> {
	const { request, requestUrl, eventPrefix, logger, signatureValidator, span } =
		params;
	const signature = extractTwilioSignature(request);

	// Two-phase validation invariant:
	// 1) reject missing signatures before body reads
	// 2) when signature exists, preflight config before body read, then verify
	//    cryptographic signature immediately after minimal form parsing
	if (!signature) {
		const missingSignatureResult = validateTwilioWebhookSignature({
			signature,
			url: requestUrl,
			params: {},
			eventPrefix,
			direction: "internal",
			logger,
			signatureValidator,
			span,
			requestUrl,
		});
		if (!missingSignatureResult.success) {
			return { success: false, response: missingSignatureResult.response };
		}
	}

	if (signature) {
		try {
			signatureValidator.assertConfigured?.();
		} catch (error) {
			logger.log("error", {
				event: `whatsapp.${eventPrefix}.config_error`,
				direction: "internal",
				error: error instanceof Error ? error.message : String(error),
				details: { requestUrl },
			});
			span.setStatus({
				code: SpanStatusCode.ERROR,
				message: "Webhook configuration error",
			});
			return {
				success: false,
				response: createTextUtf8Response({
					body: "Server misconfigured",
					status: 500,
					contentType: TEXT_PLAIN_UTF8_CONTENT_TYPE,
				}),
			};
		}
	}

	const rawParams = await parseFormData(request);

	const signatureResult = validateTwilioWebhookSignature({
		signature,
		url: requestUrl,
		params: rawParams,
		eventPrefix,
		direction: "internal",
		logger,
		signatureValidator,
		span,
		requestUrl,
	});

	if (!signatureResult.success) {
		return { success: false, response: signatureResult.response };
	}

	return { success: true, rawParams };
}

export type PayloadParseResult<T> =
	| { success: true; payload: T }
	| { success: false; response: Response };

export interface WebhookHandlerConfig<TPayload, TResult> {
	eventPrefix: WebhookEventPrefix;
	parsePayload: (
		rawParams: Record<string, string>,
		span: Span,
		logger: WhatsAppLogger,
	) => PayloadParseResult<TPayload>;
	processCallback: (
		payload: TPayload,
		span: Span,
	) => TResult | Promise<TResult>;
}

export interface WebhookHandlerDeps {
	signatureValidator: WhatsAppWebhookSignatureValidator;
	logger: WhatsAppLogger;
}

export interface WebhookHandlerParams {
	request: Request;
	requestUrl: string;
}

/**
 * Execute the common webhook handler pattern:
 * 1. Validate signature
 * 2. Parse payload
 * 3. Process callback
 */
export async function executeWebhookHandler<TPayload, TResult>(
	params: WebhookHandlerParams,
	deps: WebhookHandlerDeps,
	config: WebhookHandlerConfig<TPayload, TResult>,
	span: Span,
): Promise<TResult | Response> {
	const validationResult = await validateWebhookRequest({
		request: params.request,
		requestUrl: params.requestUrl,
		eventPrefix: config.eventPrefix,
		logger: deps.logger,
		signatureValidator: deps.signatureValidator,
		span,
	});

	if (!validationResult.success) {
		return validationResult.response;
	}

	const payloadResult = config.parsePayload(
		validationResult.rawParams,
		span,
		deps.logger,
	);

	if (!payloadResult.success) {
		return payloadResult.response;
	}

	return config.processCallback(payloadResult.payload, span);
}
