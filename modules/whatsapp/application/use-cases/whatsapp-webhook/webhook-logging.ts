import type { E164PhoneNumber, MessageSid } from "@/modules/kernel/domain";
import type {
	WebhookLogInput,
	WebhookLogRepository,
	WebhookStatus,
} from "@/modules/webhooks";
import {
	sourceLabel,
	toE164PhoneNumber,
	type WhatsAppNumber,
} from "../../../domain";

function normalizeLogNumber(
	value: E164PhoneNumber | WhatsAppNumber | undefined | null,
): E164PhoneNumber | null | undefined {
	if (value === undefined || value === null) {
		return value;
	}
	return toE164PhoneNumber(value);
}

export async function updateWebhookProcessingStatus(params: {
	webhookLogRepository: WebhookLogRepository;
	messageSid: MessageSid;
	status: "processing" | "processed" | "processing_error";
	requestUrl?: string | undefined;
	error?: string | null | undefined;
}): Promise<boolean> {
	const result = await params.webhookLogRepository.upsertByMessageSid({
		source: sourceLabel,
		messageSid: params.messageSid,
		status: params.status,
		requestUrl: params.requestUrl,
		error: params.error ?? null,
	});
	return result !== null;
}

export async function saveWebhookLog(
	webhookLogRepository: WebhookLogRepository,
	entry: Omit<WebhookLogInput, "source">,
): Promise<void> {
	await webhookLogRepository.save({ ...entry, source: sourceLabel });
}

export async function saveProcessingErrorLog(params: {
	webhookLogRepository: WebhookLogRepository;
	messageSid: MessageSid;
	fromNumber: E164PhoneNumber | WhatsAppNumber;
	toNumber: E164PhoneNumber | WhatsAppNumber;
	requestUrl: string;
	error: string;
	direction?: "inbound" | "outbound";
}): Promise<void> {
	await saveWebhookLog(params.webhookLogRepository, {
		direction: params.direction ?? "inbound",
		status: "processing_error",
		requestUrl: params.requestUrl,
		messageSid: params.messageSid,
		fromNumber: normalizeLogNumber(params.fromNumber),
		toNumber: normalizeLogNumber(params.toNumber),
		error: params.error,
	});
}

export async function saveOutboundWebhookLog(params: {
	webhookLogRepository: WebhookLogRepository;
	requestUrl: string | undefined;
	fromNumber: E164PhoneNumber | WhatsAppNumber;
	toNumber: E164PhoneNumber | WhatsAppNumber;
	response: string;
	messageSid?: MessageSid | undefined;
	status?: WebhookStatus | undefined;
}): Promise<void> {
	await saveWebhookLog(params.webhookLogRepository, {
		direction: "outbound",
		status: params.status ?? "sent",
		requestUrl: params.requestUrl,
		messageSid: params.messageSid,
		fromNumber: normalizeLogNumber(params.fromNumber),
		toNumber: normalizeLogNumber(params.toNumber),
		payload: { message: params.response },
	});
}

export async function saveTypingFailedLog(params: {
	webhookLogRepository: WebhookLogRepository;
	messageSid: MessageSid;
	error: string;
}): Promise<void> {
	await saveWebhookLog(params.webhookLogRepository, {
		status: "typing_failed",
		messageSid: params.messageSid,
		error: params.error,
	});
}

export async function saveSendFailedLog(params: {
	webhookLogRepository: WebhookLogRepository;
	from?: E164PhoneNumber | WhatsAppNumber | undefined;
	to: E164PhoneNumber | WhatsAppNumber;
	response: string;
	error: string;
	errorDetails?: Record<string, unknown> | undefined;
}): Promise<void> {
	await saveWebhookLog(params.webhookLogRepository, {
		direction: "outbound",
		status: "send_failed",
		fromNumber: normalizeLogNumber(params.from),
		toNumber: normalizeLogNumber(params.to),
		error: params.error,
		payload: params.errorDetails
			? { message: params.response, errorDetails: params.errorDetails }
			: { message: params.response },
	});
}
