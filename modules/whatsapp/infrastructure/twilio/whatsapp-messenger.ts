import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { MessageSid } from "@/modules/kernel/domain";
import type {
	SendWhatsAppMessageParams,
	SendWhatsAppMessageResult,
	WhatsAppMessenger,
} from "../../application/ports/whatsapp-messenger";
import { createTwilioClient, type TwilioClient } from "./twilio-client-factory";
import { getTwilioErrorMetadata } from "./twilio-error-adapter";
import { sendWhatsAppMessageWithRetry } from "./twilio-message-sender";
import { sendTypingIndicator } from "./twilio-typing-indicator";

export interface CreateWhatsAppMessengerDependencies {
	clock: Clock;
	client?: TwilioClient;
}

/**
 * Create a WhatsApp messenger adapter.
 *
 * The adapter implements the WhatsAppMessenger port with Twilio infrastructure.
 * Includes full orchestration: chunking, rate limiting, and retry.
 */
export function createWhatsAppMessenger(
	dependencies: CreateWhatsAppMessengerDependencies,
): WhatsAppMessenger {
	const client = dependencies.client ?? createTwilioClient();
	const { clock } = dependencies;

	return {
		async sendTypingIndicator(messageSid: MessageSid) {
			await sendTypingIndicator(client, messageSid);
		},

		sendMessageWithRetry(
			params: SendWhatsAppMessageParams,
		): Promise<SendWhatsAppMessageResult> {
			return sendWhatsAppMessageWithRetry({ client, clock }, params);
		},

		getErrorMetadata: getTwilioErrorMetadata,
	};
}
