import { z } from "zod";
import { baseEnvSchema, parseEnv } from "@/modules/kernel/config/env-schema";

const envSchema = baseEnvSchema.extend({
	EXTERNAL_USER_VERIFICATION_WINDOW_HOURS: z.coerce
		.number()
		.int()
		.positive()
		.optional(),
});

const env = parseEnv(envSchema);

export interface ExternalUserVerificationConfig {
	windowHours: number;
}

export function getExternalUserVerificationConfig(): ExternalUserVerificationConfig {
	return {
		windowHours: env.EXTERNAL_USER_VERIFICATION_WINDOW_HOURS ?? 24,
	};
}
