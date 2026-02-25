/**
 * Twilio Conversations API typing indicator.
 * Sends "is typing" notifications to users.
 */

import type { Span } from "@opentelemetry/api";
import { SpanStatusCode, trace } from "@opentelemetry/api";
import type { MessageSid } from "@/modules/kernel/domain";
import { logWhatsAppEvent, setWhatsAppSpanAttributes } from "../observability";
import type { TwilioClient } from "./twilio-client-factory";
import { TwilioTypingIndicatorError } from "./twilio-error-adapter";

const tracer = trace.getTracer("whatsapp-twilio");

interface TypingIndicatorStatusParams {
	messageSid: MessageSid;
	span: Span;
	success: boolean;
}

interface SpanErrorDetails {
	exception: Error;
	message: string;
}

const setTypingIndicatorStatus = ({
	messageSid,
	span,
	success,
}: TypingIndicatorStatusParams): void => {
	logWhatsAppEvent("info", {
		event: "whatsapp.typing.sent",
		direction: "outbound",
		messageSid,
		status: success ? "success" : "failure",
	});

	span.setStatus({
		code: success ? SpanStatusCode.OK : SpanStatusCode.ERROR,
	});
};

const getSpanErrorDetails = (error: unknown): SpanErrorDetails => {
	if (error instanceof Error) {
		return { exception: error, message: error.message };
	}

	const message = String(error);
	return { exception: new TwilioTypingIndicatorError(error), message };
};

export function sendTypingIndicator(
	client: TwilioClient,
	messageSid: MessageSid,
): Promise<void> {
	return tracer.startActiveSpan("twilio.typing_indicator", async (span) => {
		setWhatsAppSpanAttributes(span, {
			event: "whatsapp.typing",
			direction: "outbound",
			messageSid,
		});
		span.setAttribute("twilio.operation", "typing_indicator");
		span.setAttribute("twilio.message_sid", messageSid);

		try {
			const { success } = await client.messaging.v2.typingIndicator.create({
				messageId: messageSid,
				channel: "whatsapp",
			});

			setTypingIndicatorStatus({ messageSid, span, success });
		} catch (error) {
			const { exception, message } = getSpanErrorDetails(error);
			span.recordException(exception);
			span.setStatus({ code: SpanStatusCode.ERROR, message });
			throw exception;
		} finally {
			span.end();
		}
	});
}
