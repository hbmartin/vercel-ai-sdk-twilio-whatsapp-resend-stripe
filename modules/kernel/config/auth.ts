import { z } from "zod";
import { baseEnvSchema, parseEnv } from "./env-schema";

const envSchema = baseEnvSchema.extend({
	AUTH_SECRET: z.string().min(1),
});

const env = parseEnv(envSchema);

export function getAuthSecret(): string {
	return env.AUTH_SECRET;
}
