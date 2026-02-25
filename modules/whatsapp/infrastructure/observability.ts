import type { Span } from "@opentelemetry/api";

export type { Span } from "@opentelemetry/api";

import { getRequestContext, log } from "@/modules/kernel/observability";
import type {
	WhatsAppLogFields,
	WhatsAppLogLevel,
} from "../application/ports/whatsapp-logger";

export type { WhatsAppCorrelationIds } from "../application/ports/whatsapp-logger";

const tagMappings: Array<{
	field: keyof Pick<
		WhatsAppLogFields,
		"direction" | "status" | "messageSid" | "waId" | "chatId" | "messageSource"
	>;
	tag: string;
}> = [
	{ field: "direction", tag: "whatsapp.direction" },
	{ field: "status", tag: "whatsapp.status" },
	{ field: "messageSid", tag: "whatsapp.message_sid" },
	{ field: "waId", tag: "whatsapp.wa_id" },
	{ field: "chatId", tag: "whatsapp.chat_id" },
	{ field: "messageSource", tag: "whatsapp.message_source" },
];

const extraFields: Array<
	keyof Pick<WhatsAppLogFields, "requestUrl" | "fromNumber" | "toNumber">
> = ["requestUrl", "fromNumber", "toNumber"];

function buildSentryTags(fields: WhatsAppLogFields): Record<string, string> {
	const tags: Record<string, string> = {
		"whatsapp.event": fields.event,
	};

	for (const mapping of tagMappings) {
		const value = fields[mapping.field];
		if (typeof value === "string") {
			tags[mapping.tag] = value;
		}
	}

	return tags;
}

function buildSentryExtras(fields: WhatsAppLogFields): Record<string, unknown> {
	const extras: Record<string, unknown> = {};

	for (const field of extraFields) {
		const value = fields[field];
		if (value !== undefined) {
			extras[field] = value;
		}
	}

	return extras;
}

// Fields from tagMappings excluded from details (logged at top level by logWhatsAppEvent)
const excludeFromDetails: ReadonlySet<string> = new Set([
	"direction",
	"chatId",
]);

function buildDetails(
	fields: WhatsAppLogFields,
): Record<string, unknown> | undefined {
	const details: Record<string, unknown> = {};

	// Add fields from tag mappings (excluding those logged at top level)
	for (const mapping of tagMappings) {
		if (!excludeFromDetails.has(mapping.field)) {
			const value = fields[mapping.field];
			if (value !== undefined) {
				details[mapping.field] = value;
			}
		}
	}

	// Add all extra fields
	for (const field of extraFields) {
		const value = fields[field];
		if (value !== undefined) {
			details[field] = value;
		}
	}

	const mergedDetails = fields.details
		? { ...details, ...fields.details }
		: details;

	return Object.keys(mergedDetails).length > 0 ? mergedDetails : undefined;
}

/**
 * Log WhatsApp events with structured data.
 *
 * Observability is handled via:
 * - Structured logs (captured by Vercel's log ingestion)
 * - OpenTelemetry spans: Created in service.ts/twilio.ts, exported via @vercel/otel
 * - Sentry: Error events are captured with full context for alerting
 */
export function logWhatsAppEvent(
	level: WhatsAppLogLevel,
	fields: WhatsAppLogFields,
): void {
	const ctx = getRequestContext();
	const requestId = fields.requestId ?? ctx?.requestId ?? fields.messageSid;
	const sentryExtras = buildSentryExtras(fields);

	log("whatsapp", level, {
		event: fields.event,
		direction: fields.direction,
		requestId,
		chatId: fields.chatId,
		error: fields.error,
		exception: fields.exception,
		details: buildDetails(fields),
		sentryTags: buildSentryTags(fields),
		sentryExtras:
			Object.keys(sentryExtras).length > 0 ? sentryExtras : undefined,
	});
}

const spanAttributeMappings: Array<{
	field: keyof WhatsAppLogFields;
	attribute: string;
}> = [
	{ field: "event", attribute: "whatsapp.event" },
	{ field: "direction", attribute: "whatsapp.direction" },
	{ field: "messageSid", attribute: "whatsapp.message_sid" },
	{ field: "waId", attribute: "whatsapp.wa_id" },
	{ field: "chatId", attribute: "whatsapp.chat_id" },
	{ field: "requestUrl", attribute: "whatsapp.request_url" },
	{ field: "fromNumber", attribute: "whatsapp.from_number" },
	{ field: "toNumber", attribute: "whatsapp.to_number" },
	{ field: "status", attribute: "whatsapp.status" },
	{ field: "error", attribute: "whatsapp.error" },
	{ field: "messageSource", attribute: "whatsapp.message_source" },
];

export function setWhatsAppSpanAttributes(
	span: Span,
	fields: Partial<WhatsAppLogFields>,
): void {
	const ctx = getRequestContext();
	const requestId = fields.requestId ?? ctx?.requestId ?? fields.messageSid;

	if (requestId) {
		span.setAttribute("request_id", requestId);
	}

	for (const mapping of spanAttributeMappings) {
		const value = fields[mapping.field];
		if (value !== undefined) {
			span.setAttribute(mapping.attribute, String(value));
		}
	}
}
