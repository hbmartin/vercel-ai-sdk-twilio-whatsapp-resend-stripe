import "server-only";

import { z } from "zod";
import { baseEnvSchema, parseEnv } from "@/modules/kernel/config/env-schema";
import {
	isTestEnvironment,
	nodeEnv,
} from "@/modules/kernel/config/environment";
import { ConfigurationError } from "@/modules/kernel/domain";
import {
	PROVIDER_CHAT_MODEL_KEY,
	PROVIDER_LANGUAGE_MODEL_KEYS,
	type ProviderLanguageModelKey,
} from "./model-keys";

export type { ProviderLanguageModelKey } from "./model-keys";

const envSchema = baseEnvSchema.extend({
	OPENAI_API_KEY: z.string().min(1).optional(),
	ANTHROPIC_API_KEY: z.string().min(1).optional(),
	AI_GATEWAY_API_KEY: z.string().min(1).optional(),
	VERCEL_AI_API_KEY: z.string().min(1).optional(),
	EDGE_CONFIG: z.string().optional(),
	WHATSAPP_CHAT_MODEL: z.enum(PROVIDER_LANGUAGE_MODEL_KEYS).optional(),
});

type AiEnv = z.infer<typeof envSchema>;
let cachedEnv: AiEnv | undefined;

function getEnv(): AiEnv {
	if (cachedEnv === undefined) {
		cachedEnv = parseEnv(envSchema);
	}
	return cachedEnv;
}

function shouldEnforce(): boolean {
	const env = getEnv();
	const isTestLike = isTestEnvironment || nodeEnv === "test";
	return env.SKIP_ENV_VALIDATION !== "true" && !isTestLike;
}

export interface AiConfig {
	whatsappChatModel: ProviderLanguageModelKey;
	/**
	 * Raw OPENAI_API_KEY from environment. May be null even when hasOpenAiKey is true,
	 * in which case aiGatewayApiKey should be used instead.
	 * @see getEffectiveOpenAiKey for centralized fallback logic
	 */
	openAiApiKey: string | null;
	/**
	 * Raw ANTHROPIC_API_KEY from environment. May be null even when hasAnthropicKey is true,
	 * in which case aiGatewayApiKey should be used instead.
	 * @see getEffectiveAnthropicKey for centralized fallback logic
	 */
	anthropicApiKey: string | null;
	/**
	 * AI_GATEWAY_API_KEY or VERCEL_AI_API_KEY from environment.
	 * Used as a fallback when provider-specific keys are not set.
	 */
	aiGatewayApiKey: string | null;
	/**
	 * True if OpenAI calls can be made (either via openAiApiKey or aiGatewayApiKey).
	 * When true but openAiApiKey is null, use aiGatewayApiKey instead.
	 */
	hasOpenAiKey: boolean;
	/**
	 * True if Anthropic calls can be made (either via anthropicApiKey or aiGatewayApiKey).
	 * When true but anthropicApiKey is null, use aiGatewayApiKey instead.
	 */
	hasAnthropicKey: boolean;
}

let cachedAiConfig: AiConfig | null = null;

export function getAiConfig(): AiConfig {
	if (cachedAiConfig) {
		return cachedAiConfig;
	}

	const env = getEnv();
	const aiGatewayApiKey =
		env.AI_GATEWAY_API_KEY ?? env.VERCEL_AI_API_KEY ?? null;
	const hasOpenAiKey = Boolean(env.OPENAI_API_KEY || aiGatewayApiKey);
	const hasAnthropicKey = Boolean(env.ANTHROPIC_API_KEY || aiGatewayApiKey);
	const missing: string[] = [];

	if (!hasOpenAiKey) {
		missing.push("OPENAI_API_KEY or AI_GATEWAY_API_KEY");
	}
	if (!hasAnthropicKey) {
		missing.push("ANTHROPIC_API_KEY or AI_GATEWAY_API_KEY");
	}

	if (missing.length > 0 && shouldEnforce()) {
		throw new ConfigurationError(
			`Missing AI configuration: ${missing.join(", ")}`,
			{
				missingEnvVars: missing,
			},
		);
	}

	cachedAiConfig = {
		whatsappChatModel: env.WHATSAPP_CHAT_MODEL ?? PROVIDER_CHAT_MODEL_KEY,
		openAiApiKey: env.OPENAI_API_KEY ?? null,
		anthropicApiKey: env.ANTHROPIC_API_KEY ?? null,
		aiGatewayApiKey,
		hasOpenAiKey,
		hasAnthropicKey,
	};

	return cachedAiConfig;
}

/**
 * Returns the effective OpenAI API key, preferring the direct key over the gateway.
 * Use this instead of manually checking openAiApiKey ?? aiGatewayApiKey.
 */
export function getEffectiveOpenAiKey(): string | null {
	const config = getAiConfig();
	return config.openAiApiKey ?? config.aiGatewayApiKey;
}

/**
 * Returns the effective Anthropic API key, preferring the direct key over the gateway.
 * Use this instead of manually checking anthropicApiKey ?? aiGatewayApiKey.
 */
export function getEffectiveAnthropicKey(): string | null {
	const config = getAiConfig();
	return config.anthropicApiKey ?? config.aiGatewayApiKey;
}

export function getEdgeConfigConnectionString(): string | undefined {
	return getEnv().EDGE_CONFIG;
}
