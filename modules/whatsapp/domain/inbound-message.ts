import type { Attachment } from "@/modules/chats";
import type {
	E164PhoneNumber,
	MessageId,
	MessageSid,
	MessageSourceLabel,
} from "@/modules/kernel/domain";
import type { WhatsAppNumber, WhatsAppWaId } from "./whatsapp-utils";

export const sourceLabel: MessageSourceLabel = "whatsapp";

// TODO: fix to/from types. use zod?
export interface InboundMessage {
	messageSid: MessageSid;
	fromNumber: E164PhoneNumber | WhatsAppNumber;
	toNumber: E164PhoneNumber | WhatsAppNumber;
	body?: string | undefined;
	profileName?: string | undefined;
	waId?: WhatsAppWaId | undefined;
	numMedia: number;
	attachments: Attachment[];
	dbMessageId?: MessageId | undefined;
}
