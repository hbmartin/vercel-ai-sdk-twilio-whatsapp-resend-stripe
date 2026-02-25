import type { Span } from "@opentelemetry/api";
import { SpanStatusCode, trace } from "@opentelemetry/api";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { NotificationGateway } from "@/modules/notifications";
import type { DebuggerEventRepository } from "../../application/ports/debugger-event-repository";
import type { WhatsAppLogger } from "../../application/ports/whatsapp-logger";
import type { WhatsAppWebhookSignatureValidator } from "../../application/ports/whatsapp-webhook-validator";
import {
	asResourceSid,
	asTwilioDebuggerEventId,
	asTwilioSid,
	asUrlString,
} from "../../domain";
import {
	type TwilioDebuggerLevel,
	type TwilioDebuggerPayloadContent,
	type TwilioDebuggerWebhookPayload,
	twilioDebuggerWebhookSchema,
} from "../../transport/http/twilio-webhook";
import {
	executeWebhookHandler,
	type PayloadParseResult,
} from "../../transport/http/twilio-webhook-utils";
import { logWhatsAppEvent, setWhatsAppSpanAttributes } from "../observability";

const tracer = trace.getTracer("twilio-debugger");

/**
 * Parsed and normalized debugger callback data.
 */
export interface DebuggerCallbackData {
	sid: string;
	accountSid: string;
	parentAccountSid: string | undefined;
	timestamp: string;
	level: TwilioDebuggerLevel;
	payload: TwilioDebuggerPayloadContent;
}

/**
 * Result of processing a debugger callback.
 */
export interface DebuggerCallbackResult {
	success: boolean;
	sid: string;
	level: TwilioDebuggerLevel;
	isError: boolean;
	notificationSent: boolean;
}

export function parseDebuggerCallbackPayload(
	formData: Record<string, string>,
): TwilioDebuggerWebhookPayload | undefined {
	const result = twilioDebuggerWebhookSchema.safeParse(formData);
	if (!result.success) {
		return;
	}
	return result.data;
}

export function normalizeDebuggerCallback(
	payload: TwilioDebuggerWebhookPayload,
): DebuggerCallbackData {
	return {
		sid: payload.Sid,
		accountSid: payload.AccountSid,
		parentAccountSid: payload.ParentAccountSid,
		timestamp: payload.Timestamp,
		level: payload.Level,
		payload: payload.Payload,
	};
}

function getDebuggerEventName(level: TwilioDebuggerLevel): string {
	return level === "ERROR"
		? "whatsapp.debugger.error"
		: "whatsapp.debugger.warning";
}

function logDebuggerCallback(
	data: DebuggerCallbackData,
	event: string,
	isError: boolean,
): void {
	logWhatsAppEvent(isError ? "error" : "warn", {
		event,
		direction: "internal",
		details: {
			sid: data.sid,
			accountSid: data.accountSid,
			parentAccountSid: data.parentAccountSid,
			timestamp: data.timestamp,
			level: data.level,
			errorCode: data.payload.error_code,
			resourceSid: data.payload.resource_sid,
			serviceSid: data.payload.service_sid,
			moreInfo: data.payload.more_info,
			webhook: data.payload.webhook,
		},
	});
}

export interface DebuggerCallbackHandlerDeps {
	signatureValidator: WhatsAppWebhookSignatureValidator;
	logger: WhatsAppLogger;
	notificationGateway: NotificationGateway;
	debuggerEventRepository: DebuggerEventRepository;
	clock: Clock;
}

export interface DebuggerCallbackHandlerParams {
	request: Request;
	requestUrl: string;
}

function createPayloadParser(logger: WhatsAppLogger) {
	return function parsePayload(
		rawParams: Record<string, string>,
		span: Span,
	): PayloadParseResult<TwilioDebuggerWebhookPayload> {
		const payload = parseDebuggerCallbackPayload(rawParams);
		if (!payload) {
			logger.log("error", {
				event: "whatsapp.debugger.invalid_payload",
				direction: "internal",
				details: { rawParams },
			});
			span.setStatus({
				code: SpanStatusCode.ERROR,
				message: "Invalid debugger callback payload",
			});
			return {
				success: false,
				response: new Response("Invalid payload", { status: 400 }),
			};
		}
		return { success: true, payload };
	};
}

function setSpanAttributesForDebugger(
	span: Span,
	data: DebuggerCallbackData,
	eventName: string,
	isError: boolean,
): void {
	setWhatsAppSpanAttributes(span, {
		event: eventName,
		direction: "internal",
	});
	span.setAttribute("twilio.debugger.sid", data.sid);
	span.setAttribute("twilio.debugger.level", data.level);
	span.setAttribute("twilio.debugger.is_error", isError);
	if (data.payload.error_code !== undefined) {
		span.setAttribute("twilio.error_code", data.payload.error_code);
	}
	if (data.payload.resource_sid !== undefined) {
		span.setAttribute("twilio.resource_sid", data.payload.resource_sid);
	}
}

async function sendErrorNotification(
	data: DebuggerCallbackData,
	notificationGateway: NotificationGateway,
	logger: WhatsAppLogger,
): Promise<boolean> {
	try {
		const errorCode = data.payload.error_code ?? "unknown";
		const resourceSid = data.payload.resource_sid ?? "unknown";
		const moreInfo = data.payload.more_info ?? "";

		await notificationGateway.sendAdminAlert({
			title: `Twilio Error: ${errorCode}`,
			message: `Resource: ${resourceSid}\nTimestamp: ${data.timestamp}${moreInfo ? `\nMore info: ${moreInfo}` : ""}`,
		});
		return true;
	} catch (error) {
		logger.log("error", {
			event: "whatsapp.debugger.notification_failed",
			direction: "internal",
			error: error instanceof Error ? error.message : String(error),
			details: { sid: data.sid, level: data.level },
		});
		return false;
	}
}

interface ProcessDebuggerCallbackParams {
	payload: TwilioDebuggerWebhookPayload;
	span: Span;
	notificationGateway: NotificationGateway;
	debuggerEventRepository: DebuggerEventRepository;
	logger: WhatsAppLogger;
	clock: Clock;
}

async function processDebuggerCallback(
	params: ProcessDebuggerCallbackParams,
): Promise<DebuggerCallbackResult> {
	const {
		payload,
		span,
		notificationGateway,
		debuggerEventRepository,
		logger,
		clock,
	} = params;
	const data = normalizeDebuggerCallback(payload);
	const isError = data.level === "ERROR";
	const eventName = getDebuggerEventName(data.level);

	setSpanAttributesForDebugger(span, data, eventName, isError);
	logDebuggerCallback(data, eventName, isError);

	const receivedAt = new Date(data.timestamp);
	const resolvedReceivedAt = Number.isNaN(receivedAt.getTime())
		? clock.now()
		: receivedAt;
	await debuggerEventRepository.save({
		id: asTwilioDebuggerEventId(crypto.randomUUID()),
		twilioSid: asTwilioSid(data.sid),
		level: data.level,
		...(data.payload.error_code && { errorCode: data.payload.error_code }),
		...(data.payload.resource_sid && {
			resourceSid: asResourceSid(data.payload.resource_sid),
		}),
		...(data.payload.more_info && {
			moreInfoUrl: asUrlString(data.payload.more_info),
		}),
		...(data.payload.webhook && { webhookDetails: data.payload.webhook }),
		receivedAt: resolvedReceivedAt,
	});

	let notificationSent = false;
	if (isError) {
		notificationSent = await sendErrorNotification(
			data,
			notificationGateway,
			logger,
		);
	}

	span.setStatus({ code: SpanStatusCode.OK });

	return {
		success: true,
		sid: data.sid,
		level: data.level,
		isError,
		notificationSent,
	};
}

/**
 * Create a handler for Twilio debugger callback webhooks.
 */
export function createDebuggerCallbackHandler(
	deps: DebuggerCallbackHandlerDeps,
) {
	const parsePayload = createPayloadParser(deps.logger);

	return function handleDebuggerCallback(
		params: DebuggerCallbackHandlerParams,
	): Promise<DebuggerCallbackResult | Response> {
		return tracer.startActiveSpan(
			"twilio.debugger_callback",
			async (span): Promise<DebuggerCallbackResult | Response> => {
				try {
					return await executeWebhookHandler(
						params,
						deps,
						{
							eventPrefix: "debugger",
							parsePayload,
							processCallback: (payload) =>
								processDebuggerCallback({
									payload,
									span,
									notificationGateway: deps.notificationGateway,
									debuggerEventRepository: deps.debuggerEventRepository,
									logger: deps.logger,
									clock: deps.clock,
								}),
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
