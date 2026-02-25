import { parsePhoneNumberFromString } from "libphonenumber-js";

export function formatInvitePhone(phone: string): string {
	const parsed = parsePhoneNumberFromString(phone);
	return parsed ? parsed.formatInternational() : phone;
}
