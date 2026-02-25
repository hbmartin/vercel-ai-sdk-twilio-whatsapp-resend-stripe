import { trace } from "@opentelemetry/api";
import type { ToolSet } from "ai";
import { generateText, stepCountIs } from "ai";
import {
	createToolsForUser,
	DEMO_SYSTEM_PROMPT,
	LLM_CONFIG,
} from "@/modules/ai";
import { createAiTelemetrySettings } from "@/modules/ai/application/telemetry/ai-telemetry-settings";
import { DEFAULT_CHAT_MODEL, myProvider } from "@/modules/ai/config/providers";
import { toE164PhoneNumber } from "@/modules/kernel/domain";
import {
	getRequestContext,
	recordAiLatency,
	recordChatMessage,
	recordChatRequest,
	recordTokenUsage,
} from "@/modules/kernel/observability";
import {
	logWhatsAppEvent,
	setWhatsAppSpanAttributes,
} from "@/modules/whatsapp/infrastructure/observability";
import type {
	GenerateResponseWithSpanParams,
	GenerationSpanAttributesParams,
} from "./contracts";
import { handleAiFailure } from "./failure-handling";
import { WHATSAPP_RESPONDER_EVENTS } from "./observability-contract";
import { logAndValidateResponse } from "./response-validation";
import { resolveSystemPrompt } from "./system-prompt-resolution";

const aiSdkTracer = trace.getTracer("whatsapp-ai-sdk");

function setGenerationSpanAttributes(
	params: GenerationSpanAttributesParams,
): void {
	setWhatsAppSpanAttributes(params.span, {
		event: "whatsapp.llm.generate",
		direction: "internal",
		messageSid: params.payload.messageSid,
		waId: params.payload.waId,
		chatId: params.chatId,
		requestUrl: params.requestUrl,
	});

	params.span.setAttribute("llm.operation", "generateText");
	if (params.modelId) {
		params.span.setAttribute("llm.model_id", params.modelId);
	}
}

function buildTools(
	params: GenerateResponseWithSpanParams,
): ReturnType<typeof createToolsForUser> {
	return createToolsForUser({
		user: {
			id: params.user.id,
			status: params.user.status,
			onboardingProfile: params.user.onboardingProfile ?? undefined,
			onboardingSummary: params.user.onboardingSummary ?? undefined,
		},
		listUpcomingEvents: params.dependencies.listUpcomingEvents,
		rsvpToEvent: params.dependencies.rsvpToEvent,
		requestIntroduction: params.dependencies.requestIntroduction,
		lookupIntroRequests: params.dependencies.lookupIntroRequests,
		checkConsentStatus: params.dependencies.checkConsentStatus,
		respondToConsentRequest: params.dependencies.respondToConsentRequest,
		confirmConnection: params.dependencies.confirmConnection,
		submitIntroFeedback: params.dependencies.submitIntroFeedback,
		getPaymentLink: params.dependencies.getPaymentLink,
		completeOnboarding: params.dependencies.completeOnboarding,
	});
}

function isDemoMode(params: GenerateResponseWithSpanParams): boolean {
	const phone = toE164PhoneNumber(params.payload.fromNumber);
	return params.dependencies.isDemoPhoneNumber(phone);
}

type PromptAndTools =
	| {
			flow: "demo";
			system: typeof DEMO_SYSTEM_PROMPT;
			tools: ToolSet & Record<string, never>;
	  }
	| { flow: "inbound-reply"; system: string; tools: ToolSet };

async function resolvePromptAndTools(
	params: GenerateResponseWithSpanParams,
): Promise<PromptAndTools> {
	const demo = isDemoMode(params);
	if (demo) {
		logWhatsAppEvent("info", {
			event: WHATSAPP_RESPONDER_EVENTS.promptDemoMode,
			direction: "internal",
			chatId: params.chatId,
			messageSid: params.payload.messageSid,
			waId: params.payload.waId,
			requestUrl: params.requestUrl,
		});
		return { flow: "demo", system: DEMO_SYSTEM_PROMPT, tools: {} };
	}
	return {
		flow: "inbound-reply",
		system: await resolveSystemPrompt(params),
		tools: buildTools(params),
	};
}

async function generateFullResponse(
	params: GenerateResponseWithSpanParams,
	model: NonNullable<
		GenerateResponseWithSpanParams["dependencies"]["languageModel"]
	>,
): Promise<Awaited<ReturnType<typeof generateText>>> {
	const { flow, system, tools } = await resolvePromptAndTools(params);
	logWhatsAppEvent("info", {
		event: WHATSAPP_RESPONDER_EVENTS.processingResponseStarted,
		direction: "internal",
		chatId: params.chatId,
		messageSid: params.payload.messageSid,
		waId: params.payload.waId,
		requestUrl: params.requestUrl,
		details: {
			userStatus: params.user.status,
			enabledTools: Object.keys(tools),
		},
	});
	return generateText({
		model,
		system,
		messages: params.history,
		tools,
		stopWhen: stepCountIs(5),
		maxRetries: LLM_CONFIG.maxRetries,
		abortSignal: AbortSignal.timeout(LLM_CONFIG.timeoutMs),
		experimental_telemetry: createAiTelemetrySettings({
			functionId: "generate-whatsapp-response",
			tracer: aiSdkTracer,
			metadata: {
				channel: "whatsapp",
				flow,
				requestId: getRequestContext()?.requestId,
				chatId: params.chatId,
				messageSid: params.payload.messageSid,
				waId: params.payload.waId,
				userKind: params.user.kind,
				userStatus: params.user.status,
			},
		}),
	});
}

export async function generateResponseWithSpan(
	params: GenerateResponseWithSpanParams,
): Promise<string> {
	const model =
		params.dependencies.languageModel ??
		myProvider.languageModel(DEFAULT_CHAT_MODEL);
	const modelLabel = model.modelId?.trim() || "unknown-model";
	const startedAtMs = params.dependencies.clock.now().getTime();

	setGenerationSpanAttributes({
		span: params.span,
		payload: params.payload,
		chatId: params.chatId,
		modelId: model.modelId,
		requestUrl: params.requestUrl,
	});
	recordChatRequest({ model: modelLabel });

	const elapsedMs = () => {
		const ms = params.dependencies.clock.now().getTime() - startedAtMs;
		return ms >= 0 ? ms : 0;
	};

	try {
		const result = await generateFullResponse(params, model);
		const validation = await logAndValidateResponse({
			dependencies: params.dependencies,
			span: params.span,
			chatId: params.chatId,
			inboundMessageId: params.inboundMessageId,
			payload: params.payload,
			requestUrl: params.requestUrl,
			text: result.text,
			finishReason: result.finishReason,
			usage: result.usage,
			toolCalls: result.toolCalls,
			// toolResults from generateText only contains the last step's results;
			// collect across all steps so the descriptor system sees tool calls
			// that were followed by a text-generation step.
			toolResults:
				result.steps?.flatMap((step) => step.toolResults) ?? result.toolResults,
		});

		recordAiLatency(elapsedMs(), {
			model: modelLabel,
			success: validation.success,
		});
		recordTokenUsage(result.usage.inputTokens, {
			model: modelLabel,
			type: "input",
		});
		recordTokenUsage(result.usage.outputTokens, {
			model: modelLabel,
			type: "output",
		});
		recordTokenUsage(result.usage.totalTokens, {
			model: modelLabel,
			type: "total",
		});
		if (validation.success) {
			recordChatMessage({ model: modelLabel });
		}
		return validation.response;
	} catch (error) {
		recordAiLatency(elapsedMs(), { model: modelLabel, success: false });
		return handleAiFailure({
			dependencies: params.dependencies,
			span: params.span,
			error,
			chatId: params.chatId,
			inboundMessageId: params.inboundMessageId,
			payload: params.payload,
			...(params.requestUrl ? { requestUrl: params.requestUrl } : {}),
		});
	}
}
