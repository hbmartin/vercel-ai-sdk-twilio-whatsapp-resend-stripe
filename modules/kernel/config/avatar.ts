import "server-only";

import { z } from "zod";
import { baseEnvSchema, parseEnv } from "./env-schema";

const envSchema = baseEnvSchema.extend({
	AVATAR_NAME: z.string().trim().min(1).default("Agent"),
});

const env = parseEnv(envSchema);

export function getAvatarName(): string {
	return env.AVATAR_NAME;
}
