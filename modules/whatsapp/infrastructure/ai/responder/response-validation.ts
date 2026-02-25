import { SpanStatusCode } from "@opentelemetry/api";
import { FALLBACK_RESPONSE, isValidWhatsAppResponse } from "@/modules/ai";
import { sourceLabel } from "@/modules/whatsapp/domain";
import {
	logWhatsAppEvent,
	setWhatsAppSpanAttributes,
} from "@/modules/whatsapp/infrastructure/observability";
import type {
	NonEmptyToolResolutions,
	ResponseValidationParams,
	ResponseValidationResult,
	ToolResolutionResult,
} from "./contracts";
import {
	buildToolFallbackDetails,
	WHATSAPP_RESPONDER_EVENTS,
} from "./observability-contract";
import {
	isFailedToolResolution,
	resolveResponseFromToolResults,
} from "./tool-result-resolution";

function setToolFallbackSpanAttributes(params: {
	span: ResponseValidationParams["span"];
	dominantToolResolution: ToolResolutionResult;
}): void {
	setWhatsAppSpanAttributes(params.span, {
		event: "whatsapp.tool.fallback",
		direction: "internal",
	});
	params.span.setAttribute(
		"tool.fallback.name",
		params.dominantToolResolution.toolName,
	);
	params.span.setAttribute(
		"tool.fallback.outcome",
		params.dominantToolResolution.outcome,
	);
}

function selectDominantToolResolution(
	toolResolutions: NonEmptyToolResolutions,
): ToolResolutionResult {
	// Prefer first failure to align fallback attribution with escalations.
	return toolResolutions.find(isFailedToolResolution) ?? toolResolutions[0];
}

async function escalateToolFailure(
	params: ResponseValidationParams,
	toolResolution: ToolResolutionResult,
): Promise<void> {
	params.span.setStatus({
		code: SpanStatusCode.ERROR,
		message: `tool_${toolResolution.toolName}_${toolResolution.outcome}`,
	});

	logWhatsAppEvent("warn", {
		event: WHATSAPP_RESPONDER_EVENTS.toolFailureEscalation,
		direction: "internal",
		messageSid: params.payload.messageSid,
		waId: params.payload.waId,
		chatId: params.chatId,
		details: {
			toolName: toolResolution.toolName,
			outcome: toolResolution.outcome,
		},
	});

	await params.dependencies.webhookLogRepository.save({
		source: sourceLabel,
		status: "escalation_tool_failure",
		requestUrl: params.requestUrl,
		error: `Tool ${toolResolution.toolName} failed with outcome: ${toolResolution.outcome}`,
		payload: {
			chatId: params.chatId,
			messageId: params.inboundMessageId,
			toolName: toolResolution.toolName,
			outcome: toolResolution.outcome,
			timestamp: params.dependencies.clock.now().toISOString(),
		},
	});
}

async function escalateInvalidResponse(
	params: ResponseValidationParams,
): Promise<string> {
	params.span.setStatus({
		code: SpanStatusCode.ERROR,
		message: "invalid_response",
	});

	const toolCallNames = params.toolCalls.map((tc) => tc.toolName);
	const toolResultSummaries = params.toolResults.map((tr) => ({
		toolName: tr.toolName,
		outputType: typeof tr.output,
		outputKeys:
			tr.output !== null &&
			tr.output !== undefined &&
			typeof tr.output === "object"
				? Object.keys(tr.output)
				: undefined,
	}));

	logWhatsAppEvent("warn", {
		event: WHATSAPP_RESPONDER_EVENTS.invalidResponse,
		direction: "internal",
		messageSid: params.payload.messageSid,
		waId: params.payload.waId,
		chatId: params.chatId,
		details: {
			messageLength: params.text.length,
			finishReason: params.finishReason,
			usage: params.usage,
			toolCallNames,
			toolResultSummaries,
			hasToolCalls: params.toolCalls.length > 0,
			hasToolResults: params.toolResults.length > 0,
		},
	});

	await params.dependencies.webhookLogRepository.save({
		source: sourceLabel,
		status: "escalation_ai_failure",
		requestUrl: params.requestUrl,
		error: "AI response failed validation",
		payload: {
			chatId: params.chatId,
			messageId: params.inboundMessageId,
			failureType: params.text ? "invalid_response" : "empty_response",
			finishReason: params.finishReason,
			toolCallNames,
			toolResultSummaries,
			totalTokens: params.usage.totalTokens,
			timestamp: params.dependencies.clock.now().toISOString(),
		},
	});

	return FALLBACK_RESPONSE;
}

export async function logAndValidateResponse(
	params: ResponseValidationParams,
): Promise<ResponseValidationResult> {
	logWhatsAppEvent("info", {
		event: WHATSAPP_RESPONDER_EVENTS.processingResponseGenerated,
		chatId: params.chatId,
		requestUrl: params.requestUrl,
		details: {
			text: params.text,
			finishReason: params.finishReason,
			usage: params.usage,
			toolResults: params.toolResults,
		},
	});

	const toolResolutions = resolveResponseFromToolResults(params.toolResults);
	if (toolResolutions !== null) {
		const dominantToolResolution =
			selectDominantToolResolution(toolResolutions);

		logWhatsAppEvent("info", {
			event: WHATSAPP_RESPONDER_EVENTS.toolFallbackResolved,
			chatId: params.chatId,
			details: buildToolFallbackDetails({
				toolResolutions,
				dominantResolution: dominantToolResolution,
				text: params.text,
				finishReason: params.finishReason,
			}),
		});
		setToolFallbackSpanAttributes({
			span: params.span,
			dominantToolResolution,
		});

		const failures = toolResolutions.filter(isFailedToolResolution);
		await Promise.all(
			failures.map((failure) => escalateToolFailure(params, failure)),
		);

		const combinedResponse = toolResolutions
			.map((r) => r.response)
			.join("\n\n");
		if (failures.length > 0) {
			return { response: combinedResponse, success: false };
		}

		params.span.setStatus({ code: SpanStatusCode.OK });
		return { response: combinedResponse, success: true };
	}

	if (!isValidWhatsAppResponse(params.text)) {
		return {
			response: await escalateInvalidResponse(params),
			success: false,
		};
	}

	params.span.setStatus({ code: SpanStatusCode.OK });
	return { response: params.text, success: true };
}
