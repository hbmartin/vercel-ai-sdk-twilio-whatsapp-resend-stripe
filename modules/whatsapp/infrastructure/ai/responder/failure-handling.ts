import { SpanStatusCode } from "@opentelemetry/api";
import {
	classifyAIError,
	getFailureResponse,
	getSafeErrorMessage,
} from "@/modules/ai";
import type { ChatId } from "@/modules/chats";
import type { MessageId } from "@/modules/kernel/domain";
import { recordSpanException } from "@/modules/kernel/observability";
import type { InboundMessage } from "@/modules/whatsapp/domain";
import { sourceLabel } from "@/modules/whatsapp/domain";
import {
	logWhatsAppEvent,
	type Span,
} from "@/modules/whatsapp/infrastructure/observability";
import type { WhatsAppAiResponderDependencies } from "./contracts-dependencies";
import { WHATSAPP_RESPONDER_EVENTS } from "./observability-contract";

export async function handleAiFailure(params: {
	dependencies: WhatsAppAiResponderDependencies;
	span: Span;
	error: unknown;
	chatId: ChatId;
	inboundMessageId: MessageId;
	payload: InboundMessage;
	requestUrl?: string;
}): Promise<string> {
	const failureType = classifyAIError(params.error);
	const errorMessage = getSafeErrorMessage(params.error);

	recordSpanException(params.span, params.error);

	params.span.setStatus({
		code: SpanStatusCode.ERROR,
		message: errorMessage,
	});

	logWhatsAppEvent("error", {
		event: WHATSAPP_RESPONDER_EVENTS.llmFailure,
		direction: "internal",
		messageSid: params.payload.messageSid,
		waId: params.payload.waId,
		chatId: params.chatId,
		error: errorMessage,
		details: { failureType },
	});

	await params.dependencies.webhookLogRepository.save({
		source: sourceLabel,
		status: "escalation_ai_failure",
		requestUrl: params.requestUrl,
		error: errorMessage,
		payload: {
			chatId: params.chatId,
			messageId: params.inboundMessageId,
			failureType,
			timestamp: params.dependencies.clock.now().toISOString(),
		},
	});

	return getFailureResponse(failureType);
}
