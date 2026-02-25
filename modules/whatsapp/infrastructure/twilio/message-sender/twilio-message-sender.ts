import { sleep, withRetry } from "@/modules/kernel/application/retry";
import { InternalError, ValidationError } from "@/modules/kernel/domain";
import { WHATSAPP_LIMITS } from "@/modules/whatsapp/config";
import { chunkMessageByNewlines } from "@/modules/whatsapp/domain";
import { logWhatsAppEvent } from "@/modules/whatsapp/infrastructure/observability";
import { isTwilioErrorRetryable } from "../twilio-error-adapter";
import { sendWhatsAppMessage } from "./twilio-message-send";
import { reserveRateLimitTokens } from "./twilio-rate-limiter";
import { logChunkingInfo, logRetryInfo } from "./twilio-send-telemetry";
import type {
	SendMessageParams,
	SendMessageResult,
	TwilioMessageSenderDependencies,
} from "./types";

function sendSingleMessageWithRetry(
	deps: TwilioMessageSenderDependencies,
	params: Omit<SendMessageParams, "client">,
): Promise<{ result: SendMessageResult; attempts: number }> {
	return withRetry(() => sendWhatsAppMessage(deps, params), {
		maxAttempts: WHATSAPP_LIMITS.retry.maxAttempts,
		baseDelayMs: WHATSAPP_LIMITS.retry.baseDelayMs,
		maxDelayMs: WHATSAPP_LIMITS.retry.maxDelayMs,
		context: "twilio-send",
		shouldRetry: (error) => isTwilioErrorRetryable(error),
	});
}

function validateMessage(params: Omit<SendMessageParams, "client">): void {
	if (!params.response || params.response.trim().length === 0) {
		throw new ValidationError("Cannot send empty message", {
			fieldErrors: { response: ["Message content cannot be empty"] },
		});
	}
}

function buildChunks(response: string): string[] {
	const chunks = chunkMessageByNewlines(
		response,
		WHATSAPP_LIMITS.maxMessageLength,
	);

	if (chunks.length === 0) {
		throw new ValidationError("No message chunks to send", {
			fieldErrors: {
				response: ["Message produced no chunks after processing"],
			},
		});
	}

	return chunks;
}

function logSendStart(params: {
	sendParams: Omit<SendMessageParams, "client">;
	chunkCount: number;
}): void {
	const { sendParams, chunkCount } = params;
	const { to, from, correlation, response } = sendParams;

	logWhatsAppEvent("info", {
		event: "twilio.outbound.start",
		direction: "outbound",
		...correlation,
		toNumber: to,
		fromNumber: from,
		details: {
			messageLength: response.length,
			chunkCount,
		},
	});
}

function logSendComplete(params: {
	sendParams: Omit<SendMessageParams, "client">;
	results: SendMessageResult[];
	totalAttempts: number;
	durationMs: number;
	chunkCount: number;
}): SendMessageResult {
	const { sendParams, results, totalAttempts, durationMs, chunkCount } = params;
	const { to, from, correlation } = sendParams;

	const lastResult = results.at(-1);
	if (!lastResult) {
		throw new InternalError("Unexpected: no results after sending all chunks");
	}

	logWhatsAppEvent("info", {
		event: "twilio.outbound.complete",
		direction: "outbound",
		...correlation,
		toNumber: to,
		fromNumber: from,
		status: lastResult.status,
		details: {
			durationMs,
			chunkCount,
			totalAttempts,
			messageSids: results.map((result) => result.sid),
			finalMessageSid: lastResult.sid,
			finalStatus: lastResult.status,
		},
	});

	return lastResult;
}

async function sendChunksWithRetries(
	deps: TwilioMessageSenderDependencies,
	params: Omit<SendMessageParams, "client">,
	chunks: string[],
): Promise<{ results: SendMessageResult[]; totalAttempts: number }> {
	const { to, correlation } = params;
	const results: SendMessageResult[] = [];
	let totalAttempts = 0;

	for (const [chunkIndex, chunk] of chunks.entries()) {
		if (results.length > 0) {
			// biome-ignore lint/performance/noAwaitInLoops: intentional delay between chunks for rate limiting
			await sleep(WHATSAPP_LIMITS.chunkDelayMs);
		}

		const chunkParams = { ...params, response: chunk };

		const { result, attempts } = await sendSingleMessageWithRetry(
			deps,
			chunkParams,
		);
		totalAttempts += attempts;

		logRetryInfo({
			attempts,
			chunkIndex,
			totalChunks: chunks.length,
			resultSid: result.sid,
			to,
			correlation,
		});
		results.push(result);
	}

	return { results, totalAttempts };
}

/**
 * Send a WhatsApp message with rate limiting, retry logic, and chunking for long messages.
 *
 * ## Behavior
 * - **Chunking**: Messages over 1600 chars are split by newlines and sent as multiple messages
 * - **Rate limiting**: Sender-level token bucket to respect Twilio's 80 MPS limit per WhatsApp sender.
 *   Tokens for ALL chunks are reserved atomically up front before any sends occur.
 * - **Retry**: Exponential backoff for transient failures on individual chunk sends
 * - **Error classification**: Distinguishes retryable vs permanent failures
 *
 * ## Atomicity
 * Rate limit tokens are reserved for all chunks before sending begins. This ensures:
 * - No partial delivery due to rate limit exhaustion mid-send
 * - All-or-nothing reservation: either all chunks can be sent, or none are attempted
 * - Individual chunk send failures (network, Twilio errors) are retried independently
 *
 * @returns The result from the last chunk sent (or the only message if no chunking needed)
 * @throws RateLimitExceededError if insufficient rate limit capacity for all chunks
 * @throws Error if all retries exhausted or permanent failure encountered
 */

export async function sendWhatsAppMessageWithRetry(
	deps: TwilioMessageSenderDependencies,
	params: Omit<SendMessageParams, "client">,
): Promise<SendMessageResult> {
	const { clock } = deps;
	const { to, correlation, response } = params;
	const startTime = clock.now().getTime();

	validateMessage(params);

	// Calculate chunks up front to determine total tokens needed
	const chunks = buildChunks(response);

	// Log start of send operation
	logSendStart({ sendParams: params, chunkCount: chunks.length });

	logChunkingInfo(response, chunks, to, correlation);

	// Reserve rate limit tokens for ALL chunks atomically before sending any
	// This prevents partial delivery if rate limit is exhausted mid-send
	await reserveRateLimitTokens(chunks.length, to, correlation);

	const { results, totalAttempts } = await sendChunksWithRetries(
		deps,
		params,
		chunks,
	);

	const durationMs = clock.now().getTime() - startTime;

	// Log completion summary
	return logSendComplete({
		sendParams: params,
		results,
		totalAttempts,
		durationMs,
		chunkCount: chunks.length,
	});
}
