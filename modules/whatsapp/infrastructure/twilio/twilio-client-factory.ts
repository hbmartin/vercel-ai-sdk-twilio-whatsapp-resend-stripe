/**
 * Factory for creating Twilio client instances.
 * Handles configuration caching and client instantiation.
 */
import twilio from "twilio";
import {
	getTwilioConfig,
	type TwilioConfig,
	WHATSAPP_LIMITS,
} from "@/modules/whatsapp/config";

export type TwilioClient = twilio.Twilio;

let cachedTwilioConfig: TwilioConfig | null = null;

/**
 * Get Twilio config with lazy loading and caching.
 * Config is cached at module level for performance.
 */
export function getLazyTwilioConfig(): TwilioConfig {
	if (!cachedTwilioConfig) {
		cachedTwilioConfig = getTwilioConfig();
	}
	return cachedTwilioConfig;
}

/**
 * Create a new Twilio client instance.
 * Uses cached config for efficiency.
 */
export function createTwilioClient(): TwilioClient {
	const config = getLazyTwilioConfig();
	return twilio(config.accountSid, config.authToken, {
		autoRetry: true,
		maxRetries: WHATSAPP_LIMITS.twilioAutoRetryMaxRetries,
	});
}
