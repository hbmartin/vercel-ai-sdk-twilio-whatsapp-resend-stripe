import type { Span } from "@opentelemetry/api";
import { SpanStatusCode, trace } from "@opentelemetry/api";
import type { MessageStatus as TwilioMessageStatus } from "twilio/lib/rest/api/v2010/account/message";
import {
	asMessageSid,
	type E164PhoneNumber,
	toE164PhoneNumber,
} from "@/modules/kernel/domain";
import type { WhatsAppLogger } from "../../application/ports/whatsapp-logger";
import type { WhatsAppWebhookSignatureValidator } from "../../application/ports/whatsapp-webhook-validator";
import type { UpdateDeliveryStatus } from "../../application/use-cases/update-delivery-status";
import { parseDeliveryStatus } from "../../domain";
import {
	type TwilioStatusWebhookPayload,
	twilioStatusWebhookSchema,
} from "../../transport/http/twilio-webhook";
import {
	executeWebhookHandler,
	type PayloadParseResult,
} from "../../transport/http/twilio-webhook-utils";
import { logWhatsAppEvent, setWhatsAppSpanAttributes } from "../observability";

const tracer = trace.getTracer("whatsapp-status");

/**
 * Parsed and normalized status callback data.
 */
export interface StatusCallbackData {
	messageSid: string;
	status: TwilioMessageStatus;
	accountSid: string;
	from: E164PhoneNumber;
	to: E164PhoneNumber;
	errorCode: string | undefined;
	errorMessage: string | undefined;
	channelStatusMessage: string | undefined;
	eventType: string | undefined;
}

/**
 * Result of processing a status callback.
 */
export interface StatusCallbackResult {
	success: boolean;
	messageSid: string;
	status: TwilioMessageStatus;
	isTerminalStatus: boolean;
	isFailure: boolean;
}

const TERMINAL_STATUSES: ReadonlySet<TwilioMessageStatus> = new Set([
	"delivered",
	"undelivered",
	"failed",
	"read",
	"canceled",
]);

const FAILURE_STATUSES: ReadonlySet<TwilioMessageStatus> = new Set([
	"failed",
	"undelivered",
]);

function isTerminalStatus(status: TwilioMessageStatus): boolean {
	return TERMINAL_STATUSES.has(status);
}

function isFailureStatus(status: TwilioMessageStatus): boolean {
	return FAILURE_STATUSES.has(status);
}

/**
 * Parse raw form data into a StatusCallbackPayload using zod validation.
 */
export function parseStatusCallbackPayload(
	formData: Record<string, string>,
): TwilioStatusWebhookPayload | undefined {
	const result = twilioStatusWebhookSchema.safeParse(formData);
	if (!result.success) {
		return;
	}
	return result.data;
}

export function normalizeStatusCallback(
	payload: TwilioStatusWebhookPayload,
): StatusCallbackData {
	return {
		messageSid: payload.MessageSid,
		status: payload.MessageStatus,
		accountSid: payload.AccountSid,
		from: toE164PhoneNumber(payload.From),
		to: toE164PhoneNumber(payload.To),
		errorCode: payload.ErrorCode,
		errorMessage: payload.ErrorMessage,
		channelStatusMessage: payload.ChannelStatusMessage,
		eventType: payload.EventType,
	};
}

const STATUS_EVENT_MAP: Record<TwilioMessageStatus, string> = {
	delivered: "whatsapp.status.delivered",
	partially_delivered: "whatsapp.status.delivered",
	read: "whatsapp.status.read",
	failed: "whatsapp.status.failed",
	undelivered: "whatsapp.status.failed",
	sent: "whatsapp.status.sent",
	queued: "whatsapp.status.progress",
	sending: "whatsapp.status.progress",
	accepted: "whatsapp.status.progress",
	scheduled: "whatsapp.status.progress",
	canceled: "whatsapp.status.canceled",
	receiving: "whatsapp.status.unknown",
	received: "whatsapp.status.unknown",
};

function getStatusEventName(status: TwilioMessageStatus): string {
	return STATUS_EVENT_MAP[status] ?? "whatsapp.status.unknown";
}

function logStatusCallback(
	data: StatusCallbackData,
	event: string,
	isFailure: boolean,
): void {
	logWhatsAppEvent(isFailure ? "error" : "info", {
		event,
		direction: "outbound",
		messageSid: data.messageSid,
		fromNumber: data.from,
		toNumber: data.to,
		status: data.status,
		error: isFailure
			? (data.errorMessage ?? data.channelStatusMessage)
			: undefined,
		details: {
			accountSid: data.accountSid,
			errorCode: data.errorCode,
			errorMessage: data.errorMessage,
			channelStatusMessage: data.channelStatusMessage,
			eventType: data.eventType,
			isTerminal: isTerminalStatus(data.status),
		},
	});
}

export interface StatusCallbackHandlerDeps {
	signatureValidator: WhatsAppWebhookSignatureValidator;
	logger: WhatsAppLogger;
	updateDeliveryStatus: (
		params: UpdateDeliveryStatus.Params,
	) => Promise<UpdateDeliveryStatus.Result>;
}

export interface StatusCallbackHandlerParams {
	request: Request;
	requestUrl: string;
}

function createPayloadParser(logger: WhatsAppLogger) {
	return function parsePayload(
		rawParams: Record<string, string>,
		span: Span,
	): PayloadParseResult<TwilioStatusWebhookPayload> {
		const payload = parseStatusCallbackPayload(rawParams);
		if (!payload) {
			logger.log("error", {
				event: "whatsapp.status.invalid_payload",
				direction: "internal",
				details: { rawParams },
			});
			span.setStatus({
				code: SpanStatusCode.ERROR,
				message: "Invalid status callback payload",
			});
			return {
				success: false,
				response: new Response("Invalid payload", { status: 400 }),
			};
		}
		return { success: true, payload };
	};
}

function setSpanAttributesForStatus(
	span: Span,
	data: StatusCallbackData,
	eventName: string,
	isTerminal: boolean,
	isFailure: boolean,
): void {
	setWhatsAppSpanAttributes(span, {
		event: eventName,
		direction: "outbound",
		messageSid: data.messageSid,
		fromNumber: data.from,
		toNumber: data.to,
		status: data.status,
	});
	span.setAttribute("twilio.status.is_terminal", isTerminal);
	span.setAttribute("twilio.status.is_failure", isFailure);
	if (data.errorCode !== undefined) {
		span.setAttribute("twilio.error_code", data.errorCode);
	}
}

async function processStatusCallback(
	payload: TwilioStatusWebhookPayload,
	span: Span,
	updateDeliveryStatus: StatusCallbackHandlerDeps["updateDeliveryStatus"],
): Promise<StatusCallbackResult> {
	const data = normalizeStatusCallback(payload);
	const isFailure = isFailureStatus(data.status);
	const isTerminal = isTerminalStatus(data.status);
	const eventName = getStatusEventName(data.status);

	setSpanAttributesForStatus(span, data, eventName, isTerminal, isFailure);
	logStatusCallback(data, eventName, isFailure);
	const statusToStore =
		data.status === "partially_delivered" ? "delivered" : data.status;
	const deliveryStatus = parseDeliveryStatus(statusToStore);
	if (deliveryStatus) {
		try {
			await updateDeliveryStatus({
				messageSid: asMessageSid(data.messageSid),
				deliveryStatus,
			});
			span.setStatus({ code: SpanStatusCode.OK });
		} catch (error) {
			const errorString =
				error instanceof Error ? error.message : String(error);
			logWhatsAppEvent("error", {
				event: "whatsapp.status.delivery_update_failed",
				direction: "internal",
				messageSid: data.messageSid,
				status: deliveryStatus,
				error: errorString,
			});
			span.setStatus({
				code: SpanStatusCode.ERROR,
				message: `Failed to persist delivery status: ${errorString}`,
			});
		}
	} else {
		span.setStatus({ code: SpanStatusCode.OK });
	}

	return {
		success: true,
		messageSid: data.messageSid,
		status: data.status,
		isTerminalStatus: isTerminal,
		isFailure,
	};
}

/**
 * Create a handler for Twilio status callback webhooks.
 */
export function createStatusCallbackHandler(deps: StatusCallbackHandlerDeps) {
	const parsePayload = createPayloadParser(deps.logger);

	return function handleStatusCallback(
		params: StatusCallbackHandlerParams,
	): Promise<StatusCallbackResult | Response> {
		return tracer.startActiveSpan(
			"whatsapp.status_callback",
			async (span): Promise<StatusCallbackResult | Response> => {
				try {
					return await executeWebhookHandler(
						params,
						deps,
						{
							eventPrefix: "status",
							parsePayload,
							processCallback: (payload) =>
								processStatusCallback(payload, span, deps.updateDeliveryStatus),
						},
						span,
					);
				} finally {
					span.end();
				}
			},
		);
	};
}
