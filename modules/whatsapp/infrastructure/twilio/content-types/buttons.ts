import type { z } from "zod";
import type { TemplateButton, TemplateButtonType } from "../../../domain";
import type { TwilioActionSchema } from "./schemas";

/**
 * Maps Twilio button action type to our domain type.
 */
function mapButtonType(actionType: string): TemplateButtonType {
	switch (actionType.toUpperCase()) {
		case "URL":
			return "URL";
		case "PHONE_NUMBER":
		case "PHONE":
			return "PHONE_NUMBER";
		default:
			return "QUICK_REPLY";
	}
}

/** Helper to map parsed actions to template buttons */
export function mapActionsToButtons(
	actions: z.infer<typeof TwilioActionSchema>[] | undefined,
): TemplateButton[] {
	return (
		actions?.map((action) => {
			const button: TemplateButton = {
				type: mapButtonType(action.type),
				text: action.title ?? "",
			};
			if (action.url) {
				button.url = action.url;
			}
			if (action.phone) {
				button.phoneNumber = action.phone;
			}
			return button;
		}) ?? []
	);
}

/** Maps domain buttons to Twilio action format for building content types */
export function mapDomainButtonsToTwilioActions(
	buttons: TemplateButton[] | undefined,
): Array<{
	type: string;
	title: string;
	url?: string;
	phone?: string;
}> {
	return (
		buttons?.map((btn) => ({
			type: btn.type,
			title: btn.text,
			...(btn.url && { url: btn.url }),
			...(btn.phoneNumber && { phone: btn.phoneNumber }),
		})) ?? []
	);
}
