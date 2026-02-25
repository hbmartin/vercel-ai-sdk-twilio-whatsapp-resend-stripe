import type { TemplateButton } from "../../../../domain";
import { mapActionsToButtons } from "../buttons";
import {
	TwilioCallToActionContentSchema,
	TwilioCardContentSchema,
	TwilioQuickReplyContentSchema,
	WhatsAppCardContentSchema,
} from "../schemas";

function getButtonsFromCallToAction(
	types: Record<string, unknown>,
): TemplateButton[] | undefined {
	const content = types["twilio/call-to-action"];
	if (!content) {
		return;
	}

	const parsed = TwilioCallToActionContentSchema.safeParse(content);
	if (!parsed.success) {
		return;
	}

	return mapActionsToButtons(parsed.data.actions);
}

function getButtonsFromQuickReply(
	types: Record<string, unknown>,
): TemplateButton[] | undefined {
	const content = types["twilio/quick-reply"];
	if (!content) {
		return;
	}

	const parsed = TwilioQuickReplyContentSchema.safeParse(content);
	if (!parsed.success) {
		return;
	}

	return (
		parsed.data.actions?.map((action) => ({
			type: "QUICK_REPLY",
			text: action.title,
		})) ?? []
	);
}

function getButtonsFromTwilioCard(
	types: Record<string, unknown>,
): TemplateButton[] | undefined {
	const content = types["twilio/card"];
	if (!content) {
		return;
	}

	const parsed = TwilioCardContentSchema.safeParse(content);
	if (!parsed.success) {
		return;
	}

	return mapActionsToButtons(parsed.data.actions);
}

function getButtonsFromWhatsAppCard(
	types: Record<string, unknown>,
): TemplateButton[] | undefined {
	const content = types["whatsapp/card"];
	if (!content) {
		return;
	}

	const parsed = WhatsAppCardContentSchema.safeParse(content);
	if (!parsed.success) {
		return;
	}

	return mapActionsToButtons(parsed.data.actions);
}

/**
 * Extracts buttons from Twilio content types object.
 */
export function extractButtons(
	types: Record<string, unknown>,
): TemplateButton[] {
	const buttonExtractors = [
		getButtonsFromCallToAction,
		getButtonsFromQuickReply,
		getButtonsFromTwilioCard,
		getButtonsFromWhatsAppCard,
	];

	for (const extractButtonsFrom of buttonExtractors) {
		const buttons = extractButtonsFrom(types);
		if (buttons) {
			return buttons;
		}
	}

	return [];
}
