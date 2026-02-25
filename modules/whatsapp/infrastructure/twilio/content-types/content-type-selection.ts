import type { TemplateContentType } from "../../../domain";

/**
 * Maps Twilio content type strings to our domain type.
 */
const CONTENT_TYPE_MAP: Record<string, TemplateContentType | undefined> = {
	"twilio/text": "twilio/text",
	"twilio/call-to-action": "twilio/call-to-action",
	"twilio/quick-reply": "twilio/quick-reply",
	"twilio/list-picker": "twilio/list-picker",
	"twilio/card": "twilio/card",
	"twilio/carousel": "twilio/carousel",
	"whatsapp/card": "whatsapp/card",
	"whatsapp/flows": "whatsapp/flows",
	"twilio/catalog": "twilio/catalog",
};

function mapContentType(twilioType: string): TemplateContentType {
	return CONTENT_TYPE_MAP[twilioType] ?? "twilio/text";
}

/**
 * Rich content types that should be preferred over twilio/text when present.
 * Ordered by preference (more interactive types first).
 */
export const RICH_CONTENT_TYPE_PRIORITY: TemplateContentType[] = [
	"whatsapp/flows",
	"twilio/catalog",
	"twilio/carousel",
	"twilio/card",
	"whatsapp/card",
	"twilio/list-picker",
	"twilio/call-to-action",
	"twilio/quick-reply",
];

/**
 * Finds the primary content type from the types object.
 * Prefers rich content types over twilio/text when both are present.
 */
export function findPrimaryContentType(
	types: Record<string, unknown>,
): TemplateContentType {
	// Check for rich content types first (in priority order)
	for (const richType of RICH_CONTENT_TYPE_PRIORITY) {
		if (types[richType]) {
			return richType;
		}
	}

	// Fall back to twilio/text or default
	if (types["twilio/text"]) {
		return "twilio/text";
	}

	// Last resort: find any known type
	const foundType = Object.keys(types).find(
		(k) => CONTENT_TYPE_MAP[k] !== undefined,
	);
	return mapContentType(foundType ?? "twilio/text");
}
