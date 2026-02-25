import { sendWhatsAppMessageWithRetry as sendWhatsAppMessageWithRetryImpl } from "./message-sender/twilio-message-sender";
import type {
	SendMessageParams as SendMessageParamsType,
	SendMessageResult as SendMessageResultType,
	TwilioMessageSenderDependencies as TwilioMessageSenderDependenciesType,
} from "./message-sender/types";

export type SendMessageParams = SendMessageParamsType;
export type SendMessageResult = SendMessageResultType;
export type TwilioMessageSenderDependencies =
	TwilioMessageSenderDependenciesType;

export function sendWhatsAppMessageWithRetry(
	deps: TwilioMessageSenderDependencies,
	params: Omit<SendMessageParams, "client">,
): Promise<SendMessageResult> {
	return sendWhatsAppMessageWithRetryImpl(deps, params);
}
