import { z } from "zod";
import {
	type MessageSourceLabel,
	messageSourceLabelSchema,
} from "@/modules/kernel/domain";
import { InvalidMessageSourceError } from "./errors";

export const MESSAGE_SOURCE_VALUES = {
	admin: 1,
	ai: 2,
	sms: 3,
	whatsapp: 4,
} as const;

export const MESSAGE_SOURCE_LABELS = Object.fromEntries(
	Object.entries(MESSAGE_SOURCE_VALUES).map(([k, v]) => [v, k]),
) as { [K in MessageSourceValue]: MessageSourceLabel };

export type MessageSourceValue =
	(typeof MESSAGE_SOURCE_VALUES)[keyof typeof MESSAGE_SOURCE_VALUES];
const messageSourceValueSchema = z.union([
	z.literal(1),
	z.literal(2),
	z.literal(3),
	z.literal(4),
]);

const stringToSourceDispatch: Record<string, MessageSourceValue | undefined> = {
	admin: MESSAGE_SOURCE_VALUES.admin,
	ai: MESSAGE_SOURCE_VALUES.ai,
	sms: MESSAGE_SOURCE_VALUES.sms,
	whatsapp: MESSAGE_SOURCE_VALUES.whatsapp,
	"twilio:whatsapp": MESSAGE_SOURCE_VALUES.whatsapp,
};

export function parseMessageSource(
	value: string,
): MessageSourceValue | undefined {
	return stringToSourceDispatch[value];
}

export function messageSourceToLabel(
	source: MessageSourceValue,
): MessageSourceLabel {
	return MESSAGE_SOURCE_LABELS[source];
}

export function asMessageSourceValue(value: number): MessageSourceValue {
	const parsed = messageSourceValueSchema.safeParse(value);
	if (!parsed.success) {
		throw new InvalidMessageSourceError(value);
	}
	return parsed.data;
}

export function parseMessageSourceLabel(
	value: unknown,
): MessageSourceLabel | undefined {
	const result = messageSourceLabelSchema.safeParse(value);
	return result.success ? result.data : undefined;
}
