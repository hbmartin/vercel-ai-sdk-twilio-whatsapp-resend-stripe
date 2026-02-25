import "server-only";

import { z } from "zod";
import { baseEnvSchema, parseEnv } from "./env-schema";

const envSchema = baseEnvSchema.extend({
	CRON_SECRET: z.string().min(1),
});

const env = parseEnv(envSchema);

export interface CronConfig {
	cronSecret: string;
	requireAuth: boolean;
}

let cachedCronConfig: CronConfig | null = null;

export function getCronConfig(): CronConfig {
	if (cachedCronConfig) {
		return cachedCronConfig;
	}

	cachedCronConfig = {
		cronSecret: env.CRON_SECRET,
		requireAuth: Boolean(env.CRON_SECRET),
	};

	return cachedCronConfig;
}
