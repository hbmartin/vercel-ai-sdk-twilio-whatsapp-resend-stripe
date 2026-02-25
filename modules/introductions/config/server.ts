import "server-only";

import { z } from "zod";
import { baseEnvSchema, parseEnv } from "@/modules/kernel/config/env-schema";

const envSchema = baseEnvSchema.extend({
	INTRODUCTIONS_MAX_OPEN_REQUESTS: z.coerce
		.number()
		.int()
		.positive()
		.default(10),
});

type IntroductionsEnv = z.infer<typeof envSchema>;
let cachedEnv: IntroductionsEnv | undefined;

function getEnv(): IntroductionsEnv {
	if (cachedEnv === undefined) {
		cachedEnv = parseEnv(envSchema);
	}
	return cachedEnv;
}

export interface IntroductionsConfig {
	maxOpenRequests: number;
}

export function getIntroductionsConfig(): IntroductionsConfig {
	return {
		maxOpenRequests: getEnv().INTRODUCTIONS_MAX_OPEN_REQUESTS,
	};
}
