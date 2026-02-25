import type { E164PhoneNumber, MessageSid } from "@/modules/kernel/domain";
import type { WhatsAppNumber } from "../../domain";
import type { WhatsAppCorrelationIds } from "./whatsapp-logger";

export interface TwilioErrorMetadata extends Record<string, unknown> {
	status?: number | undefined;
	code?: number | undefined;
	moreInfo?: string | undefined;
	details?: Record<string, unknown> | undefined;
}

export interface SendWhatsAppMessageParams {
	to: WhatsAppNumber | E164PhoneNumber;
	from?: WhatsAppNumber | E164PhoneNumber | undefined;
	response: string;
	correlation?: WhatsAppCorrelationIds | undefined;
}

export interface SendWhatsAppMessageResult {
	sid: MessageSid;
	status: string;
}

export interface WhatsAppMessenger {
	sendTypingIndicator: (messageSid: MessageSid) => Promise<void>;
	sendMessageWithRetry: (
		params: SendWhatsAppMessageParams,
	) => Promise<SendWhatsAppMessageResult>;
	getErrorMetadata: (error: unknown) => TwilioErrorMetadata | undefined;
}
