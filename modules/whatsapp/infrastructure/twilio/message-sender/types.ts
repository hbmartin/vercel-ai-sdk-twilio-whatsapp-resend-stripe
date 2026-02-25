import type { MessageListInstanceCreateOptions } from "twilio/lib/rest/api/v2010/account/message";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { E164PhoneNumber, MessageSid } from "@/modules/kernel/domain";
import type { WhatsAppNumber } from "@/modules/whatsapp/domain";
import type {
	Span,
	WhatsAppCorrelationIds,
} from "@/modules/whatsapp/infrastructure/observability";
import type { TwilioClient } from "../twilio-client-factory";

export interface SendMessageParams {
	client: TwilioClient;
	to: E164PhoneNumber | WhatsAppNumber;
	from?: E164PhoneNumber | WhatsAppNumber | undefined;
	response: string;
	correlation?: WhatsAppCorrelationIds | undefined;
}

export interface SendMessageResult {
	sid: MessageSid;
	status: string;
}

export interface TwilioMessageSenderDependencies {
	client: TwilioClient;
	clock: Clock;
}

export interface TwilioSendParams {
	client: TwilioClient;
	payload: MessageListInstanceCreateOptions;
	span: Span;
	correlation?: WhatsAppCorrelationIds | undefined;
	to: E164PhoneNumber | WhatsAppNumber;
	from?: E164PhoneNumber | WhatsAppNumber | undefined;
}
