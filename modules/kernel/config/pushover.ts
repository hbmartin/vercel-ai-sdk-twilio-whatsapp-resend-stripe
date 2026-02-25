import "server-only";

import { z } from "zod";
import { baseEnvSchema, parseEnv } from "./env-schema";

const envSchema = baseEnvSchema.extend({
	PUSHOVER_API_TOKEN: z.string().min(1).optional(),
	PUSHOVER_USER_KEY: z.string().min(1).optional(),
});

const env = parseEnv(envSchema);

export interface PushoverCredentials {
	token: string;
	user: string;
}

/**
 * Returns Pushover credentials if both token and user key are set.
 * Returns null if not configured.
 */
export function getPushoverCredentials(): PushoverCredentials | null {
	const token = env.PUSHOVER_API_TOKEN;
	const user = env.PUSHOVER_USER_KEY;

	if (!(token && user)) {
		return null;
	}

	return { token, user };
}
