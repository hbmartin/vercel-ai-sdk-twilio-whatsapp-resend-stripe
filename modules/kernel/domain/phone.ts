import { z } from "zod";
import { ValidationError } from "./errors";

export const WHATSAPP_PREFIX = "whatsapp:";
export const E164_REGEX = /^\+[1-9]\d{1,14}$/;

/**
 * Branded type for E.164 formatted phone numbers.
 * Guarantees the value has been validated and normalized.
 * Use `toE164PhoneNumber()` to create instances.
 */
declare const E164PhoneNumberBrand: unique symbol;
export type E164PhoneNumber = string & {
	readonly [E164PhoneNumberBrand]: typeof E164PhoneNumberBrand;
};

/**
 * Zod schema that validates and produces an E164PhoneNumber.
 * Accepts either raw E.164 format or WhatsApp-prefixed format.
 */
export const e164PhoneNumberSchema = z
	.string()
	.transform((val, ctx): E164PhoneNumber => {
		const trimmed = val.trim();
		const numberPart = trimmed.toLowerCase().startsWith(WHATSAPP_PREFIX)
			? trimmed.slice(WHATSAPP_PREFIX.length)
			: trimmed;
		if (!E164_REGEX.test(numberPart)) {
			ctx.addIssue({
				code: z.ZodIssueCode.custom,
				message: "Invalid E.164 phone number format",
			});
			return z.NEVER;
		}
		return numberPart as E164PhoneNumber;
	});

export function phoneString(phone: string): string {
	return phone.trim().toLowerCase();
}

export function hasWhatsAppPrefix(value: string): boolean {
	return phoneString(value).startsWith(WHATSAPP_PREFIX);
}

/**
 * Strip WhatsApp prefix from a phone number if present.
 * Returns the E.164 number part.
 */
function stripWhatsAppPrefix(value: string): string {
	const trimmed = phoneString(value);
	return hasWhatsAppPrefix(trimmed)
		? trimmed.slice(WHATSAPP_PREFIX.length)
		: trimmed;
}

/**
 * Convert a phone number string to E.164 format.
 * Strips WhatsApp prefix if present.
 * @throws TypeError if the value is empty or whitespace
 * @throws Error if the value is not in E.164 format
 */
export function toE164PhoneNumber(value: string): E164PhoneNumber {
	const trimmedValue = phoneString(value);

	if (trimmedValue.length === 0) {
		throw new ValidationError(
			`Invalid phone number: "${value}" is empty or whitespace.`,
			{ fieldErrors: { phone: ["Phone number is empty or whitespace"] } },
		);
	}

	const normalizedValue = stripWhatsAppPrefix(trimmedValue);

	if (!E164_REGEX.test(normalizedValue)) {
		throw new ValidationError(
			`Invalid phone number: "${normalizedValue}" is not in E.164 format.`,
			{ fieldErrors: { phone: ["Phone number is not in E.164 format"] } },
		);
	}

	return normalizedValue as E164PhoneNumber;
}
