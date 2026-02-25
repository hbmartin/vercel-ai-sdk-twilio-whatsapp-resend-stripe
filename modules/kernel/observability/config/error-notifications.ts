import "server-only";

import { z } from "zod";
import { baseEnvSchema, parseEnv } from "@/modules/kernel/config/env-schema";
import { getPushoverCredentials } from "@/modules/kernel/config/pushover";

const envSchema = baseEnvSchema.extend({
	PUSHOVER_ERROR_RATE_LIMIT_MAX: z.coerce.number().int().positive().optional(),
	PUSHOVER_ERROR_RATE_LIMIT_WINDOW_SECONDS: z.coerce
		.number()
		.int()
		.positive()
		.optional(),
});

const env = parseEnv(envSchema);

export interface ErrorNotificationsConfig {
	pushoverToken: string | undefined;
	pushoverUserKey: string | undefined;
	rateLimitMax: number;
	rateLimitWindowMs: number;
}

const DEFAULT_RATE_LIMIT_MAX = 5;
const DEFAULT_RATE_LIMIT_WINDOW_SECONDS = 60;

export function getErrorNotificationsConfig(): ErrorNotificationsConfig {
	const credentials = getPushoverCredentials();
	return {
		pushoverToken: credentials?.token,
		pushoverUserKey: credentials?.user,
		rateLimitMax: env.PUSHOVER_ERROR_RATE_LIMIT_MAX ?? DEFAULT_RATE_LIMIT_MAX,
		rateLimitWindowMs:
			(env.PUSHOVER_ERROR_RATE_LIMIT_WINDOW_SECONDS ??
				DEFAULT_RATE_LIMIT_WINDOW_SECONDS) * 1000,
	};
}
