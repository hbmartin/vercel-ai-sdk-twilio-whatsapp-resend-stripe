import { z } from "zod";
import { baseEnvSchema, parseEnv } from "./env-schema";
import { createProductionHttpsUrlSchema } from "./https-url-schema";

const envSchema = baseEnvSchema.extend({
	KV_REST_API_URL: createProductionHttpsUrlSchema({
		envVarName: "KV_REST_API_URL",
	}).optional(),
	KV_REST_API_TOKEN: z.string().min(1).optional(),
});

const env = parseEnv(envSchema);

export interface RedisConfig {
	restUrl: string;
	restToken: string;
	isConfigured: boolean;
}

let cachedRedisConfig: RedisConfig | null = null;

export function getRedisConfig(): RedisConfig {
	if (cachedRedisConfig) {
		return cachedRedisConfig;
	}

	const restUrl = env.KV_REST_API_URL ?? null;
	const restToken = env.KV_REST_API_TOKEN ?? null;
	const isConfigured = Boolean(restUrl && restToken);

	cachedRedisConfig = {
		restUrl: restUrl ?? "",
		restToken: restToken ?? "",
		isConfigured,
	};

	return cachedRedisConfig;
}
