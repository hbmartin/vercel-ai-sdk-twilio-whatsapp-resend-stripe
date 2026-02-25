import { buildSystemPrompt } from "@/modules/ai";
import { logWhatsAppEvent } from "@/modules/whatsapp/infrastructure/observability";
import type { ResolveSystemPromptParams } from "./contracts";
import { WHATSAPP_RESPONDER_EVENTS } from "./observability-contract";

export function resolveSystemPrompt(
	params: ResolveSystemPromptParams,
): Promise<string> {
	const { dependencies, chatId, user } = params;

	async function resolveEnrichedFieldsWithTracing(): Promise<
		Record<string, string> | undefined
	> {
		const startMs = dependencies.clock.now().getTime();
		try {
			const fields = dependencies.resolveEnrichedFields
				? await dependencies.resolveEnrichedFields(user)
				: undefined;
			const durationMs = Math.max(
				0,
				dependencies.clock.now().getTime() - startMs,
			);
			logWhatsAppEvent("info", {
				event: WHATSAPP_RESPONDER_EVENTS.enrichmentResolved,
				chatId,
				details: {
					hasFields: fields !== undefined,
					fieldCount: fields ? Object.keys(fields).length : 0,
					fieldKeys: fields ? Object.keys(fields) : [],
					durationMs,
				},
			});
			return fields;
		} catch (error) {
			const durationMs = Math.max(
				0,
				dependencies.clock.now().getTime() - startMs,
			);
			logWhatsAppEvent("warn", {
				event: WHATSAPP_RESPONDER_EVENTS.enrichmentFailed,
				chatId,
				error: error instanceof Error ? error.message : String(error),
				details: { durationMs },
			});
			return undefined;
		}
	}

	return buildSystemPrompt({
		user: {
			name: user.name,
			status: user.status,
			onboardingProfile: user.onboardingProfile ?? undefined,
			onboardingSummary: user.onboardingSummary ?? undefined,
			email: user.email,
		},
		history: params.history,
		edgeConfig: dependencies.edgeConfig,
		resolveEnrichedFields: resolveEnrichedFieldsWithTracing,
	});
}
