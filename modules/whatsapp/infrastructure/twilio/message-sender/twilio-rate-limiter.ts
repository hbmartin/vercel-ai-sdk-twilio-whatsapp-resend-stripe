import { waitUntil } from "@vercel/functions";
import type { E164PhoneNumber } from "@/modules/kernel/domain";
import { RateLimitExceededError } from "@/modules/kernel/domain";
import { WHATSAPP_LIMITS } from "@/modules/whatsapp/config";
import type { WhatsAppNumber } from "@/modules/whatsapp/domain";
import {
	logWhatsAppEvent,
	type WhatsAppCorrelationIds,
} from "@/modules/whatsapp/infrastructure/observability";
import { getWhatsAppRateLimiter } from "@/modules/whatsapp/infrastructure/redis";

/**
 * Sender-level rate limit key.
 * Twilio's 80 MPS limit applies per WhatsApp Business sender, not per recipient.
 * All outbound messages share this single bucket regardless of recipient.
 */
const WHATSAPP_SENDER_RATE_LIMIT_KEY = "whatsapp-sender";

/**
 * Reserve rate limit tokens for a batch of messages.
 * Must be called before sending any chunks to ensure atomic delivery.
 */
export async function reserveRateLimitTokens(
	tokenCount: number,
	to: E164PhoneNumber | WhatsAppNumber,
	correlation?: WhatsAppCorrelationIds,
): Promise<void> {
	const rateLimiter = await getWhatsAppRateLimiter();
	const rateLimitResult = await rateLimiter.blockUntil(
		WHATSAPP_SENDER_RATE_LIMIT_KEY,
		WHATSAPP_LIMITS.senderRateLimitMaxWaitMs,
		tokenCount,
	);

	// Handle pending analytics promise for serverless (fire-and-forget)
	if (rateLimitResult.pending) {
		waitUntil(rateLimitResult.pending);
	}

	if (!rateLimitResult.success) {
		const error = new RateLimitExceededError({
			key: WHATSAPP_SENDER_RATE_LIMIT_KEY,
			remaining: rateLimitResult.remaining,
			reset: rateLimitResult.reset,
		});
		logWhatsAppEvent("error", {
			event: "twilio.outbound.rate_limit_failed",
			direction: "outbound",
			...correlation,
			toNumber: to,
			error: error.message,
			details: {
				tokensRequested: tokenCount,
				remaining: error.metadata.remaining,
				reset: error.metadata.reset,
			},
		});
		throw error;
	}

	logWhatsAppEvent("info", {
		event: "twilio.outbound.rate_limit_reserved",
		direction: "outbound",
		...correlation,
		toNumber: to,
		details: {
			tokensReserved: tokenCount,
			remaining: rateLimitResult.remaining,
		},
	});
}
