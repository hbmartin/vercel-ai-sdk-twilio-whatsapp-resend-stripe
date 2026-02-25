import type { TemplateCard } from "../../../../domain";
import { mapActionsToButtons } from "../buttons";
import { inferMediaTypeFromUrl } from "../media-inference";
import { TwilioCarouselContentSchema } from "../schemas";

/**
 * Extracts cards from carousel content.
 */
export function extractCards(
	types: Record<string, unknown>,
): TemplateCard[] | undefined {
	if (!types["twilio/carousel"]) {
		return;
	}

	const parsed = TwilioCarouselContentSchema.safeParse(
		types["twilio/carousel"],
	);
	if (!parsed.success) {
		return;
	}

	return parsed.data.cards?.map((card) => {
		const templateCard: TemplateCard = {};
		if (card.title) {
			templateCard.title = card.title;
		}
		if (card.body) {
			templateCard.body = card.body;
		}
		if (card.media?.[0]) {
			const url = card.media[0];
			templateCard.media = { type: inferMediaTypeFromUrl(url), url };
		}
		if (card.actions) {
			templateCard.buttons = mapActionsToButtons(card.actions);
		}
		return templateCard;
	});
}
