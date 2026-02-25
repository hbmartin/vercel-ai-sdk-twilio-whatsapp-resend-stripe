import { anthropic } from "@ai-sdk/anthropic";
import { openai } from "@ai-sdk/openai";
import type { LanguageModelV3 } from "@ai-sdk/provider";
import { customProvider, wrapLanguageModel } from "ai";
import { createLogger } from "@/modules/kernel/observability";
import {
	PROVIDER_CHAT_MODEL_KEY,
	PROVIDER_HAIKU_MODEL_KEY,
} from "./model-keys";
import { getAiConfig } from "./server";

export interface LanguageModels {
	chatModel: LanguageModelV3;
	haiku: LanguageModelV3;
}

let hasLoggedProviderConfig = false;
const providerLogger = createLogger("ai.providers");

const logProviderConfig = () => {
	if (hasLoggedProviderConfig) {
		return;
	}

	const aiConfig = getAiConfig();

	const providerConfigSnapshot = {
		hasOpenAiKey: aiConfig.hasOpenAiKey,
		hasAnthropicKey: aiConfig.hasAnthropicKey,
		hasVercelAiKey: Boolean(aiConfig.aiGatewayApiKey),
	};

	if (
		!(
			providerConfigSnapshot.hasOpenAiKey &&
			providerConfigSnapshot.hasAnthropicKey
		)
	) {
		providerLogger.warn({
			event: "ai.providers.missing_credentials",
			details: providerConfigSnapshot,
		});
	}

	hasLoggedProviderConfig = true;
};

function createProductionModels(): LanguageModels {
	return {
		chatModel: wrapLanguageModel({
			model: openai.languageModel("gpt-5-mini"),
			middleware: [],
		}),
		haiku: wrapLanguageModel({
			model: anthropic.languageModel("claude-haiku-4-5"),
			middleware: [],
		}),
	};
}

export const DEFAULT_CHAT_MODEL = PROVIDER_CHAT_MODEL_KEY;
const DEFAULT_HAIKU_MODEL = PROVIDER_HAIKU_MODEL_KEY;

/**
 * Creates an AI provider with the given language models.
 * Use this factory for dependency injection in tests.
 */
export function createAiProvider(models: LanguageModels) {
	return customProvider({
		languageModels: {
			[DEFAULT_CHAT_MODEL]: models.chatModel,
			[DEFAULT_HAIKU_MODEL]: models.haiku,
		},
	});
}

// Log provider config on module load
logProviderConfig();

/**
 * Default AI provider configured with production models.
 * For testing, use createAiProvider with mock models instead.
 */
export const myProvider = createAiProvider(createProductionModels());
