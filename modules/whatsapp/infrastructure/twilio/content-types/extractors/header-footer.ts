import { TwilioCardContentSchema, WhatsAppCardContentSchema } from "../schemas";

/**
 * Extracts header from content types.
 */
export function extractHeader(
	types: Record<string, unknown>,
): string | undefined {
	if (types["twilio/card"]) {
		const parsed = TwilioCardContentSchema.safeParse(types["twilio/card"]);
		if (parsed.success) {
			return parsed.data.title;
		}
	}

	if (types["whatsapp/card"]) {
		const parsed = WhatsAppCardContentSchema.safeParse(types["whatsapp/card"]);
		if (parsed.success && parsed.data.header?.type === "text") {
			return parsed.data.header.text;
		}
	}

	return;
}

/**
 * Extracts footer from content types.
 */
export function extractFooter(
	types: Record<string, unknown>,
): string | undefined {
	if (types["whatsapp/card"]) {
		const parsed = WhatsAppCardContentSchema.safeParse(types["whatsapp/card"]);
		if (parsed.success) {
			return parsed.data.footer;
		}
	}

	return;
}
