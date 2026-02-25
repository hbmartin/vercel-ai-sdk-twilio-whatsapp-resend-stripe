import type { MessageSourceLabel } from "@/modules/kernel/domain";

export type WhatsAppLogLevel = "info" | "warn" | "error";

export type WhatsAppDirection = "inbound" | "outbound" | "internal";

export interface WhatsAppCorrelationIds {
	messageSid?: string | undefined;
	waId?: string | undefined;
	chatId?: string | undefined;
}

export interface WhatsAppLogFields extends WhatsAppCorrelationIds {
	event: string;
	direction?: WhatsAppDirection | undefined;
	status?: string | undefined;
	requestUrl?: string | undefined;
	fromNumber?: string | undefined;
	toNumber?: string | undefined;
	error?: string | undefined;
	exception?: unknown;
	details?: Record<string, unknown> | undefined;
	requestId?: string | undefined;
	messageSource?: MessageSourceLabel | undefined;
}

export interface WhatsAppLogger {
	log: (level: WhatsAppLogLevel, fields: WhatsAppLogFields) => void;
}
