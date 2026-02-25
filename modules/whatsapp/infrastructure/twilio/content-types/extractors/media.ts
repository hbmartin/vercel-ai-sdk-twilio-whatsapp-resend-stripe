import type { TemplateMedia } from "../../../../domain";
import { inferMediaTypeFromUrl } from "../media-inference";
import {
	MediaTypeSchema,
	TwilioCardContentSchema,
	WhatsAppCardContentSchema,
} from "../schemas";

function getMediaFromTwilioCard(
	types: Record<string, unknown>,
): TemplateMedia | undefined {
	const content = types["twilio/card"];
	if (!content) {
		return;
	}

	const parsed = TwilioCardContentSchema.safeParse(content);
	if (!(parsed.success && parsed.data.media?.[0])) {
		return;
	}

	const url = parsed.data.media[0];
	return { type: inferMediaTypeFromUrl(url), url };
}

function getMediaFromWhatsAppCard(
	types: Record<string, unknown>,
): TemplateMedia | undefined {
	const content = types["whatsapp/card"];
	if (!content) {
		return;
	}

	const parsed = WhatsAppCardContentSchema.safeParse(content);
	if (!(parsed.success && parsed.data.header?.type)) {
		return;
	}

	const mediaType = MediaTypeSchema.safeParse(parsed.data.header.type);
	if (!mediaType.success) {
		return;
	}

	const media: TemplateMedia = { type: mediaType.data };
	if (parsed.data.header.url) {
		media.url = parsed.data.header.url;
	}
	return media;
}

/**
 * Extracts media from content types.
 */
export function extractMedia(
	types: Record<string, unknown>,
): TemplateMedia | undefined {
	const mediaExtractors = [getMediaFromTwilioCard, getMediaFromWhatsAppCard];

	for (const extractMediaFrom of mediaExtractors) {
		const media = extractMediaFrom(types);
		if (media) {
			return media;
		}
	}

	return;
}
