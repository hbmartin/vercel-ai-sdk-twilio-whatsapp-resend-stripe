import { type Span, SpanStatusCode } from "@opentelemetry/api";
import type { ChatId } from "@/modules/kernel/domain";
import { recordSpanException } from "@/modules/kernel/observability";
import {
	type InboundMessage,
	sourceLabel,
	WebhookClaimFailedError,
} from "../../../domain";
import { createReceiveTwilioAndRespond } from "./receive-and-respond";
import { setSpanChatId } from "./span";
import type { HandleWhatsAppWebhookDependencies } from "./types";
import {
	saveProcessingErrorLog,
	updateWebhookProcessingStatus,
} from "./webhook-logging";

export async function processWebhookSuccess(params: {
	dependencies: HandleWhatsAppWebhookDependencies;
	payload: InboundMessage;
	requestUrl: string;
	span: Span;
}): Promise<ChatId | undefined> {
	const claimResult =
		await params.dependencies.webhookLogRepository.tryClaimForProcessing({
			messageSid: params.payload.messageSid,
			requestUrl: params.requestUrl,
			source: sourceLabel,
		});

	if (!claimResult.claimed) {
		const { reason } = claimResult;
		params.span.setAttribute("whatsapp.claim_failed", true);
		params.span.setAttribute("whatsapp.claim_failure_reason", reason);

		if (
			reason === "already_processed" ||
			reason === "already_processing" ||
			reason === "already_claimed"
		) {
			params.span.setAttribute("whatsapp.duplicate", true);
			return;
		}

		throw new WebhookClaimFailedError({
			reason,
			messageSid: params.payload.messageSid,
		});
	}

	const chatId = await createReceiveTwilioAndRespond(params.dependencies)(
		params.payload,
	);

	setSpanChatId(params.span, chatId);

	await updateWebhookProcessingStatus({
		webhookLogRepository: params.dependencies.webhookLogRepository,
		messageSid: params.payload.messageSid,
		status: "processed",
	});

	params.span.setStatus({ code: SpanStatusCode.OK });

	return chatId;
}

export async function processWebhookError(params: {
	dependencies: HandleWhatsAppWebhookDependencies;
	payload: InboundMessage;
	requestUrl: string;
	span: Span;
	error: unknown;
	chatId?: ChatId | undefined;
}): Promise<void> {
	const errorMessage =
		params.error instanceof Error ? params.error.message : String(params.error);

	recordSpanException(params.span, params.error);
	params.span.setStatus({ code: SpanStatusCode.ERROR, message: errorMessage });

	params.dependencies.logger.log("error", {
		event: "whatsapp.processing.error",
		direction: "internal",
		messageSid: params.payload.messageSid,
		waId: params.payload.waId,
		chatId: params.chatId,
		requestUrl: params.requestUrl,
		error: errorMessage,
	});

	const updated = await updateWebhookProcessingStatus({
		webhookLogRepository: params.dependencies.webhookLogRepository,
		messageSid: params.payload.messageSid,
		status: "processing_error",
		requestUrl: params.requestUrl,
		error: errorMessage,
	});

	if (!updated) {
		await saveProcessingErrorLog({
			webhookLogRepository: params.dependencies.webhookLogRepository,
			messageSid: params.payload.messageSid,
			fromNumber: params.payload.fromNumber,
			toNumber: params.payload.toNumber,
			requestUrl: params.requestUrl,
			error: errorMessage,
		});
	}
}

export async function runWebhookProcessing(params: {
	dependencies: HandleWhatsAppWebhookDependencies;
	payload: InboundMessage;
	requestUrl: string;
	span: Span;
}): Promise<ChatId | undefined> {
	let chatId: ChatId | undefined;

	try {
		chatId = await processWebhookSuccess(params);
	} catch (error) {
		await processWebhookError({
			dependencies: params.dependencies,
			payload: params.payload,
			requestUrl: params.requestUrl,
			span: params.span,
			error,
			chatId,
		});
		return;
	}

	return chatId;
}
