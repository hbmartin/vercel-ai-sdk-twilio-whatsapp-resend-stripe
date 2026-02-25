import { SpanStatusCode, trace } from "@opentelemetry/api";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { asMessageSid } from "@/modules/kernel/domain";
import {
	getTwilioErrorMetadata,
	TwilioSendError,
} from "../twilio-error-adapter";
import { buildTwilioMessagePayload } from "./twilio-message-payload";
import {
	logTwilioSendFailure,
	logTwilioSendStart,
	logTwilioSent,
	setErrorSpanAttributes,
	setPayloadSpanAttributes,
	setTwilioSpanAttributes,
} from "./twilio-send-telemetry";
import type {
	SendMessageParams,
	SendMessageResult,
	TwilioMessageSenderDependencies,
	TwilioSendParams,
} from "./types";

const tracer = trace.getTracer("whatsapp-twilio");

async function executeTwilioSend(
	params: TwilioSendParams,
	clock: Clock,
): Promise<SendMessageResult> {
	const startTime = clock.now().getTime();

	logTwilioSendStart(params);
	setPayloadSpanAttributes(params.span, params.payload);

	try {
		const result = await params.client.messages.create(params.payload);
		const durationMs = clock.now().getTime() - startTime;

		params.span.setAttribute("twilio.message_sid", result.sid);
		params.span.setAttribute("twilio.status", result.status);
		params.span.setAttribute("twilio.duration_ms", durationMs);
		if (
			result.errorCode !== null ||
			result.errorMessage !== null ||
			result.status === "failed" ||
			result.status === "undelivered" ||
			result.status === "canceled"
		) {
			if (result.errorCode !== null) {
				params.span.setAttribute("twilio.error_code", result.errorCode);
			}
			if (result.errorMessage !== null) {
				params.span.setAttribute("twilio.error_message", result.errorMessage);
			}
			params.span.setStatus({ code: SpanStatusCode.ERROR });
		} else {
			params.span.setStatus({ code: SpanStatusCode.OK });
		}

		logTwilioSent(params, result, durationMs);

		return { sid: asMessageSid(result.sid), status: result.status };
	} catch (error) {
		const durationMs = clock.now().getTime() - startTime;
		const errorMessage = error instanceof Error ? error.message : String(error);
		const exception =
			error instanceof Error ? error : new TwilioSendError(error);
		const twilioErrorMeta = getTwilioErrorMetadata(error);

		params.span.recordException(exception);
		params.span.setAttribute("twilio.duration_ms", durationMs);
		params.span.setAttribute("twilio.error.message", errorMessage);
		setErrorSpanAttributes(params.span, twilioErrorMeta);
		params.span.setStatus({
			code: SpanStatusCode.ERROR,
			message: errorMessage,
		});

		logTwilioSendFailure(
			params,
			errorMessage,
			exception,
			twilioErrorMeta,
			durationMs,
		);

		throw error;
	}
}

/**
 * Send a single WhatsApp message (no retry, no rate limiting).
 * Used internally by sendWhatsAppMessageWithRetry.
 */
export function sendWhatsAppMessage(
	deps: TwilioMessageSenderDependencies,
	params: Omit<SendMessageParams, "client">,
): Promise<SendMessageResult> {
	const { client, clock } = deps;
	const { to, response, correlation } = params;
	const { payload, fromNumber, messagingServiceSid } =
		buildTwilioMessagePayload({
			to,
			from: params.from,
			response,
			correlation,
		});

	return tracer.startActiveSpan("twilio.messages.create", async (span) => {
		try {
			setTwilioSpanAttributes({
				span,
				correlation,
				to,
				from: fromNumber,
				messagingServiceSid,
			});

			return await executeTwilioSend(
				{ client, payload, span, correlation, to, from: fromNumber },
				clock,
			);
		} finally {
			span.end();
		}
	});
}
