import type { z } from "zod";
import type { TemplateContentType } from "../../../../domain";
import { RICH_CONTENT_TYPE_PRIORITY } from "../content-type-selection";
import {
	TwilioCallToActionContentSchema,
	TwilioCardContentSchema,
	TwilioCarouselContentSchema,
	TwilioCatalogContentSchema,
	TwilioListPickerContentSchema,
	TwilioQuickReplyContentSchema,
	TwilioTextContentSchema,
	WhatsAppCardContentSchema,
	WhatsAppFlowsContentSchema,
} from "../schemas";

interface BodyExtractor {
	extractBody: (data: unknown) => string | undefined;
}

/**
 * Creates a type-safe body extractor that validates with Zod and passes
 * the typed result to getBody, eliminating the need for type assertions.
 */
function createExtractor<TSchema extends z.ZodTypeAny>(
	schema: TSchema,
	getBody: (data: z.infer<TSchema>) => string,
): BodyExtractor {
	return {
		extractBody: (data: unknown) => {
			const parsed = schema.safeParse(data);
			if (!parsed.success) {
				return;
			}
			return getBody(parsed.data);
		},
	};
}

/** Maps content type to its body extractor */
const BODY_EXTRACTION_MAP: Record<TemplateContentType, BodyExtractor> = {
	"twilio/text": createExtractor(
		TwilioTextContentSchema,
		(data) => data.body ?? "",
	),
	"twilio/call-to-action": createExtractor(
		TwilioCallToActionContentSchema,
		(data) => data.body ?? "",
	),
	"twilio/quick-reply": createExtractor(
		TwilioQuickReplyContentSchema,
		(data) => data.body ?? "",
	),
	"twilio/list-picker": createExtractor(
		TwilioListPickerContentSchema,
		(data) => data.body ?? "",
	),
	"twilio/card": createExtractor(
		TwilioCardContentSchema,
		(data) => data.body ?? "",
	),
	"twilio/carousel": createExtractor(
		TwilioCarouselContentSchema,
		(data) => data.body ?? data.cards?.[0]?.body ?? "",
	),
	"whatsapp/card": createExtractor(
		WhatsAppCardContentSchema,
		(data) => data.body ?? "",
	),
	"whatsapp/flows": createExtractor(
		WhatsAppFlowsContentSchema,
		(data) => data.body ?? "",
	),
	"twilio/catalog": createExtractor(
		TwilioCatalogContentSchema,
		(data) => data.body ?? "",
	),
};

/**
 * Extracts body text from a specific content type.
 * Returns undefined if the type doesn't exist or parsing fails.
 */
function extractBodyFromType(
	types: Record<string, unknown>,
	contentType: TemplateContentType,
): string | undefined {
	const typeData = types[contentType];
	if (!typeData) {
		return;
	}

	return BODY_EXTRACTION_MAP[contentType].extractBody(typeData);
}

/**
 * Extracts body text from Twilio content types object.
 * Prioritizes the primary content type's body over twilio/text fallback.
 */
export function extractBody(
	types: Record<string, unknown>,
	primaryContentType: TemplateContentType,
): string {
	// First, try to extract body from the primary content type
	const primaryBody = extractBodyFromType(types, primaryContentType);
	if (primaryBody !== undefined && primaryBody !== "") {
		return primaryBody;
	}

	// If primary type is twilio/text or has no body, check other rich types
	// (This handles cases where the primary type exists but has empty body)
	// Use RICH_CONTENT_TYPE_PRIORITY to maintain consistent priority ordering
	for (const contentType of RICH_CONTENT_TYPE_PRIORITY) {
		if (contentType === primaryContentType) {
			continue; // Already tried
		}
		const body = extractBodyFromType(types, contentType);
		if (body !== undefined && body !== "") {
			return body;
		}
	}

	// Last resort: try twilio/text as fallback
	if (primaryContentType !== "twilio/text") {
		const textBody = extractBodyFromType(types, "twilio/text");
		if (textBody !== undefined) {
			return textBody;
		}
	}

	return "";
}
