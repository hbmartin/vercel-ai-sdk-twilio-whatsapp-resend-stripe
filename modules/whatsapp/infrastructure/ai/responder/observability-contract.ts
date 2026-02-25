import type {
	NonEmptyToolResolutions,
	ToolResolutionResult,
} from "./contracts";

export const WHATSAPP_RESPONDER_EVENTS = {
	processingResponseStarted: "whatsapp.processing.response_started",
	processingResponseGenerated: "whatsapp.processing.response_generated",
	toolFallbackResolved: "whatsapp.tool.fallback_resolved",
	toolFailureEscalation: "whatsapp.tool.failure_escalation",
	invalidResponse: "whatsapp.llm.invalid_response",
	llmFailure: "whatsapp.llm.failed",
	enrichmentResolved: "whatsapp.enrichment.resolved",
	enrichmentFailed: "whatsapp.enrichment.failed",
	promptDemoMode: "whatsapp.prompt.demo_mode",
} as const;

export interface ToolFallbackDetails extends Record<string, unknown> {
	toolName: string;
	outcome: string;
	resolutions: ReadonlyArray<{ toolName: string; outcome: string }>;
	textWasEmpty: boolean;
	finishReason: string | null | undefined;
}

export function buildToolFallbackDetails(params: {
	toolResolutions: NonEmptyToolResolutions;
	dominantResolution: ToolResolutionResult;
	text: string;
	finishReason: string | null | undefined;
}): ToolFallbackDetails {
	return {
		toolName: params.dominantResolution.toolName,
		outcome: params.dominantResolution.outcome,
		resolutions: params.toolResolutions.map((r) => ({
			toolName: r.toolName,
			outcome: r.outcome,
		})),
		textWasEmpty: params.text.length === 0,
		finishReason: params.finishReason,
	};
}
