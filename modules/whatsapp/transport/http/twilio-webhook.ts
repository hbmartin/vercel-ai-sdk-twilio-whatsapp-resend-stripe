import { z } from "zod";
import type { Attachment } from "@/modules/chats";
import { asMessageSid } from "@/modules/kernel/domain";
import type { InboundMessage } from "../../domain";
import { maybeAsWhatsAppWaId, toBrandedNumber } from "../../domain";

/**
 * Maximum number of media attachments to process per webhook.
 * Prevents unbounded iteration if NumMedia is maliciously large.
 * Twilio's actual limit is 10 media items per message.
 */
const MAX_MEDIA = 10;

/**
 * Allowed hostnames for Twilio media URLs.
 * Only URLs from these domains are accepted to prevent SSRF attacks.
 */
const ALLOWED_MEDIA_HOSTS = ["api.twilio.com"];

/**
 * Validates that a media URL is a safe HTTPS URL from Twilio's domain.
 * Returns the validated URL string or null if invalid.
 */
function validateMediaUrl(urlString: string): string | null {
	let url: URL;
	try {
		url = new URL(urlString);
	} catch {
		return null;
	}

	if (url.protocol !== "https:") {
		return null;
	}

	if (!ALLOWED_MEDIA_HOSTS.includes(url.hostname)) {
		return null;
	}

	return url.href;
}

const twilioBaseWebhookSchema = z.object({
	MessageSid: z.string(),
	From: z.string(),
	To: z.string(),
});

export const twilioWhatsAppWebhookSchema = twilioBaseWebhookSchema
	.extend({
		Body: z.string().optional(),
		NumMedia: z.coerce
			.number()
			.int()
			.min(0)
			.max(MAX_MEDIA)
			.optional()
			.default(0),
		ProfileName: z.string().optional(),
		WaId: z.string().optional(),
	})
	.passthrough();

export type TwilioWhatsAppWebhookPayload = z.infer<
	typeof twilioWhatsAppWebhookSchema
>;

/**
 * Valid Twilio message status values.
 * @see https://www.twilio.com/docs/messaging/api/message-resource#message-status-values
 */
const twilioMessageStatusSchema = z.enum([
	"accepted",
	"scheduled",
	"queued",
	"sending",
	"sent",
	"receiving",
	"received",
	"delivered",
	"partially_delivered",
	"undelivered",
	"failed",
	"read",
	"canceled",
]);

export const twilioStatusWebhookSchema = twilioBaseWebhookSchema
	.extend({
		AccountSid: z.string(),
		MessageStatus: twilioMessageStatusSchema,
		ErrorCode: z.string().optional(),
		ErrorMessage: z.string().optional(),
		ChannelStatusMessage: z.string().optional(),
		EventType: z.string().optional(),
	})
	.passthrough();

export type TwilioStatusWebhookPayload = z.infer<
	typeof twilioStatusWebhookSchema
>;

/**
 * Twilio Debugger webhook level values.
 * @see https://www.twilio.com/docs/usage/troubleshooting/debugging-event-webhook
 */
export const twilioDebuggerLevelSchema = z.enum(["ERROR", "WARNING"]);

export type TwilioDebuggerLevel = z.infer<typeof twilioDebuggerLevelSchema>;

/**
 * Nested JSON structure within the Payload field.
 * Contains details about the error/warning event.
 */
export const twilioWebhookDetailsSchema = z.object({
	type: z.string().optional(),
	request: z
		.object({
			url: z.string().optional(),
			method: z.string().optional(),
			parameters: z.record(z.string(), z.unknown()).optional(),
		})
		.optional(),
	response: z
		.object({
			status_code: z.number().optional(),
			body: z.string().optional(),
		})
		.optional(),
});

export const twilioDebuggerPayloadContentSchema = z
	.object({
		resource_sid: z.string().optional(),
		service_sid: z.string().optional(),
		error_code: z.string().optional(),
		more_info: z
			.union([
				z.string().url(),
				z.record(z.string(), z.unknown()).transform((obj) => {
					const url = obj["url"];
					if (typeof url === "string" && URL.canParse(url)) {
						return url;
					}
					return undefined;
				}),
			])
			.optional(),
		webhook: twilioWebhookDetailsSchema.optional(),
	})
	.passthrough();

export type TwilioDebuggerPayloadContent = z.infer<
	typeof twilioDebuggerPayloadContentSchema
>;

/**
 * Top-level Twilio Debugger webhook schema.
 * @see https://www.twilio.com/docs/usage/troubleshooting/debugging-event-webhook
 */
export const twilioDebuggerWebhookSchema = z.object({
	Sid: z.string(),
	AccountSid: z.string(),
	ParentAccountSid: z.string().optional(),
	Timestamp: z.string(),
	Level: twilioDebuggerLevelSchema,
	PayloadType: z.literal("application/json"),
	Payload: z.string().transform((val, ctx) => {
		try {
			const parsed = JSON.parse(val);
			const result = twilioDebuggerPayloadContentSchema.safeParse(parsed);
			if (!result.success) {
				ctx.addIssue({
					code: z.ZodIssueCode.custom,
					message: "Invalid Payload JSON structure",
				});
				return z.NEVER;
			}
			return result.data;
		} catch {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: "Invalid JSON in Payload field",
			});
			return z.NEVER;
		}
	}),
});

export type TwilioDebuggerWebhookPayload = z.infer<
	typeof twilioDebuggerWebhookSchema
>;

function extractTwilioAttachments(
	payload: TwilioWhatsAppWebhookPayload,
): Attachment[] {
	const attachmentCount = Math.min(payload.NumMedia, MAX_MEDIA);
	const attachments: Attachment[] = [];

	// Cast to allow dynamic property access for MediaUrl0, MediaUrl1, etc.
	const mediaPayload = payload as Record<string, unknown>;

	for (let index = 0; index < attachmentCount; index += 1) {
		const mediaUrlValue = mediaPayload[`MediaUrl${index}`];
		const contentTypeValue = mediaPayload[`MediaContentType${index}`];

		// Skip if not a string or empty/whitespace-only
		if (typeof mediaUrlValue !== "string") {
			continue;
		}
		const mediaUrl = mediaUrlValue.trim();
		if (mediaUrl.length === 0) {
			continue;
		}

		// Validate URL to prevent SSRF - must be HTTPS from Twilio's domain
		const validatedUrl = validateMediaUrl(mediaUrl);
		if (validatedUrl === null) {
			continue;
		}

		// Use content type only if it's a non-empty string
		const contentType =
			typeof contentTypeValue === "string" && contentTypeValue.trim().length > 0
				? contentTypeValue.trim()
				: "application/octet-stream";

		attachments.push({
			name: `media-${index + 1}`,
			url: validatedUrl,
			contentType,
		});
	}

	return attachments;
}

function mapTwilioPayloadToInboundMessage(
	payload: TwilioWhatsAppWebhookPayload,
): InboundMessage {
	const attachments = extractTwilioAttachments(payload);

	return {
		messageSid: asMessageSid(payload.MessageSid),
		fromNumber: toBrandedNumber(payload.From),
		toNumber: toBrandedNumber(payload.To),
		body: payload.Body,
		profileName: payload.ProfileName,
		waId: maybeAsWhatsAppWaId(payload.WaId),
		numMedia: payload.NumMedia,
		attachments,
	};
}

/**
 * Phase 1: Cheap URLSearchParams parsing.
 * Use this before signature validation to extract params needed for auth.
 */
export function parseRawParams(rawBody: string): Record<string, string> {
	return Object.fromEntries(new URLSearchParams(rawBody));
}

export type ValidateTwilioPayloadResult =
	| {
			success: true;
			inboundMessage: InboundMessage;
	  }
	| { success: false; error: string; issues?: z.ZodIssue[] };

/**
 * Phase 2: Zod validation and mapping to domain types.
 * Only call this AFTER signature has been validated.
 */
export function validateTwilioPayload(
	rawParams: Record<string, string>,
): ValidateTwilioPayloadResult {
	const parsedPayload = twilioWhatsAppWebhookSchema.safeParse(rawParams);

	if (!parsedPayload.success) {
		return {
			success: false,
			error: "invalid_payload",
			issues: parsedPayload.error.issues,
		};
	}

	try {
		return {
			success: true,
			inboundMessage: mapTwilioPayloadToInboundMessage(parsedPayload.data),
		};
	} catch (error) {
		return {
			success: false,
			error: error instanceof Error ? error.message : String(error),
		};
	}
}
