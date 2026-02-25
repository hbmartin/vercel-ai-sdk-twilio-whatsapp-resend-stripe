import type { TemplateListItem } from "../../../../domain";
import { TwilioListPickerContentSchema } from "../schemas";

/**
 * Extracts list items from list-picker content.
 */
export function extractListItems(
	types: Record<string, unknown>,
): TemplateListItem[] | undefined {
	if (!types["twilio/list-picker"]) {
		return;
	}

	const parsed = TwilioListPickerContentSchema.safeParse(
		types["twilio/list-picker"],
	);
	if (!(parsed.success && parsed.data.items)) {
		return;
	}

	return parsed.data.items.map((item) => ({
		item: item.item,
		id: item.id,
		...(item.description && { description: item.description }),
	}));
}

/**
 * Extracts list-picker button text from content.
 */
export function extractListPickerButton(
	types: Record<string, unknown>,
): string | undefined {
	if (!types["twilio/list-picker"]) {
		return;
	}

	const parsed = TwilioListPickerContentSchema.safeParse(
		types["twilio/list-picker"],
	);
	if (!parsed.success) {
		return;
	}

	return parsed.data.button;
}
