import type { WhatsAppWebhookSignatureValidator } from "../../application/ports/whatsapp-webhook-validator";
import { getLazyTwilioConfig } from "./twilio-client-factory";
import { validateTwilioRequest } from "./twilio-request-validator";

export function createTwilioWebhookSignatureValidator(): WhatsAppWebhookSignatureValidator {
	return {
		assertConfigured: () => {
			getLazyTwilioConfig();
		},
		validateSignature: (params) =>
			validateTwilioRequest(params.signature, params.url, params.params),
	};
}
