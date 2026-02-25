import {
	type E164PhoneNumber,
	hasWhatsAppPrefix,
	phoneString,
	toE164PhoneNumber,
	WHATSAPP_PREFIX,
} from "@/modules/kernel/domain";
import { InvalidWhatsAppWaIdError } from "./errors";

// Re-export for internal use within the whatsapp module

export {
	hasWhatsAppPrefix,
	toE164PhoneNumber,
} from "@/modules/kernel/domain";

/**
 * Branded type for WhatsApp-prefixed phone numbers (e.g., "whatsapp:+14155551234").
 * Guarantees the value has been validated and formatted.
 * Use `toWhatsAppNumber()` to create instances.
 */
declare const WhatsAppNumberBrand: unique symbol;
export type WhatsAppNumber = `whatsapp:${string}` & {
	readonly [WhatsAppNumberBrand]: typeof WhatsAppNumberBrand;
};

export function toWhatsAppNumber(value: string): WhatsAppNumber {
	return `${WHATSAPP_PREFIX}${toE164PhoneNumber(value)}` as WhatsAppNumber;
}

export function toBrandedNumber(
	value: string,
): WhatsAppNumber | E164PhoneNumber {
	const trimmedValue = phoneString(value);

	return hasWhatsAppPrefix(trimmedValue)
		? toWhatsAppNumber(trimmedValue)
		: toE164PhoneNumber(trimmedValue);
}

/**
 * Branded type for WhatsApp user identifiers (WaId).
 * This is the unique identifier WhatsApp uses for contacts.
 * Use `asWhatsAppWaId()` to create instances from raw strings.
 */
declare const WhatsAppWaIdBrand: unique symbol;
export type WhatsAppWaId = string & {
	readonly [WhatsAppWaIdBrand]: typeof WhatsAppWaIdBrand;
};

export function asWhatsAppWaId(id: string): WhatsAppWaId {
	const trimmed = id.trim();
	if (trimmed.length === 0) {
		throw new InvalidWhatsAppWaIdError("cannot be empty");
	}
	return trimmed as WhatsAppWaId;
}

export function maybeAsWhatsAppWaId(
	id: string | null | undefined,
): WhatsAppWaId | undefined {
	return id && id.trim().length > 0 ? asWhatsAppWaId(id) : undefined;
}
