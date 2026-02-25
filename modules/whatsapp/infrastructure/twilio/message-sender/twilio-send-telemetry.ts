import type { MessageListInstanceCreateOptions } from "twilio/lib/rest/api/v2010/account/message";
import type { E164PhoneNumber } from "@/modules/kernel/domain";
import type { TwilioErrorMetadata } from "@/modules/whatsapp/application/ports/whatsapp-messenger";
import type { WhatsAppNumber } from "@/modules/whatsapp/domain";
import {
	logWhatsAppEvent,
	type Span,
	setWhatsAppSpanAttributes,
	type WhatsAppCorrelationIds,
} from "@/modules/whatsapp/infrastructure/observability";
import { isTwilioErrorRetryable } from "../twilio-error-adapter";
import type { TwilioSendParams } from "./types";

export function setTwilioSpanAttributes(params: {
	span: Span;
	correlation?: WhatsAppCorrelationIds | undefined;
	to: E164PhoneNumber | WhatsAppNumber;
	from?: E164PhoneNumber | WhatsAppNumber | undefined;
	messagingServiceSid?: string | undefined;
}): void {
	setWhatsAppSpanAttributes(params.span, {
		event: "twilio.outbound.send",
		direction: "outbound",
		...params.correlation,
		toNumber: params.to,
		fromNumber: params.from,
	});
	params.span.setAttribute("twilio.operation", "messages.create");

	if (params.messagingServiceSid) {
		params.span.setAttribute(
			"twilio.messaging_service_sid",
			params.messagingServiceSid,
		);
	}
}

export function setPayloadSpanAttributes(
	span: TwilioSendParams["span"],
	payload: MessageListInstanceCreateOptions,
): void {
	span.setAttribute("twilio.payload.to", payload.to);
	if (payload.from) {
		span.setAttribute("twilio.payload.from", payload.from);
	}
	if (payload.messagingServiceSid) {
		span.setAttribute(
			"twilio.payload.messaging_service_sid",
			payload.messagingServiceSid,
		);
	}
	span.setAttribute("twilio.payload.body_length", payload.body?.length ?? 0);
}

export function setErrorSpanAttributes(
	span: TwilioSendParams["span"],
	twilioErrorMeta: TwilioErrorMetadata | undefined,
): void {
	if (!twilioErrorMeta) {
		return;
	}
	if (twilioErrorMeta.status !== undefined) {
		span.setAttribute("twilio.error.status", twilioErrorMeta.status);
	}
	if (twilioErrorMeta.code !== undefined) {
		span.setAttribute("twilio.error.code", twilioErrorMeta.code);
	}
	if (twilioErrorMeta.moreInfo) {
		span.setAttribute("twilio.error.more_info", twilioErrorMeta.moreInfo);
	}
}

export function logTwilioSendStart(params: TwilioSendParams): void {
	logWhatsAppEvent("info", {
		event: "twilio.outbound.sending",
		direction: "outbound",
		...params.correlation,
		toNumber: params.to,
		fromNumber: params.from,
		details: {
			payloadTo: params.payload.to,
			payloadFrom: params.payload.from,
			payloadMessagingServiceSid: params.payload.messagingServiceSid,
			bodyLength: params.payload.body?.length ?? 0,
			statusCallback: params.payload.statusCallback,
		},
	});
}

export function logTwilioSent(
	params: TwilioSendParams,
	result: { sid: string; status: string },
	durationMs: number,
): void {
	logWhatsAppEvent("info", {
		event: "twilio.outbound.sent",
		direction: "outbound",
		...params.correlation,
		toNumber: params.to,
		fromNumber: params.from,
		status: result.status ?? "unknown",
		details: {
			outboundMessageSid: result.sid,
			durationMs,
			twilioStatus: result.status,
		},
	});
}

export function logTwilioSendFailure(
	params: TwilioSendParams,
	errorMessage: string,
	exception: Error,
	twilioErrorMeta: TwilioErrorMetadata | undefined,
	durationMs: number,
): void {
	logWhatsAppEvent("error", {
		event: "twilio.outbound.send_failed",
		direction: "outbound",
		...params.correlation,
		toNumber: params.to,
		fromNumber: params.from,
		error: errorMessage,
		exception,
		details: {
			durationMs,
			twilioErrorStatus: twilioErrorMeta?.status,
			twilioErrorCode: twilioErrorMeta?.code,
			twilioErrorMoreInfo: twilioErrorMeta?.moreInfo,
			isRetryable: isTwilioErrorRetryable(exception),
		},
	});
}

export function logChunkingInfo(
	response: string,
	chunks: string[],
	to: E164PhoneNumber | WhatsAppNumber,
	correlation?: WhatsAppCorrelationIds,
): void {
	if (chunks.length > 1) {
		logWhatsAppEvent("info", {
			event: "twilio.outbound.chunking",
			direction: "outbound",
			...correlation,
			toNumber: to,
			details: {
				originalLength: response.length,
				chunkCount: chunks.length,
			},
		});
	}
}

interface LogRetryInfoParams {
	attempts: number;
	chunkIndex: number;
	totalChunks: number;
	resultSid: string;
	to: E164PhoneNumber | WhatsAppNumber;
	correlation?: WhatsAppCorrelationIds | undefined;
}

export function logRetryInfo(params: LogRetryInfoParams): void {
	const { attempts, chunkIndex, totalChunks, resultSid, to, correlation } =
		params;
	if (attempts > 1) {
		logWhatsAppEvent("warn", {
			event: "twilio.outbound.send_retried",
			direction: "outbound",
			...correlation,
			toNumber: to,
			details: {
				attempts,
				outboundMessageSid: resultSid,
				chunkIndex: totalChunks > 1 ? chunkIndex + 1 : undefined,
				totalChunks: totalChunks > 1 ? totalChunks : undefined,
			},
		});
	}
}
