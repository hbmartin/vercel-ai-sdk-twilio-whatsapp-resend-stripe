/**
 * Twilio webhook signature validation.
 * Verifies that incoming requests are genuinely from Twilio.
 */
import twilio from "twilio";
import { getLazyTwilioConfig } from "./twilio-client-factory";

/**
 * Validate a Twilio webhook request signature.
 *
 * @param signature - The X-Twilio-Signature header value
 * @param url - The full URL that received the request
 * @param params - The request body as key-value pairs
 * @returns true if the signature is valid
 */
export function validateTwilioRequest(
	signature: string,
	url: string,
	params: Record<string, string>,
): boolean {
	const config = getLazyTwilioConfig();
	return twilio.validateRequest(config.authToken, signature, url, params);
}
