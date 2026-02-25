import "server-only";

import { z } from "zod";
import { baseEnvSchema, parseEnv } from "@/modules/kernel/config/env-schema";
import { createProductionHttpsUrlSchema } from "@/modules/kernel/config/https-url-schema";

const envSchema = baseEnvSchema.extend({
	RESEND_API_KEY: z.string().min(1).optional(),
	RESEND_EMAIL_FROM: z.string().min(1).optional(),
	RESEND_WEBHOOK_SECRET: z.string().min(1).optional(),
	BRAND_IMAGE_URL: createProductionHttpsUrlSchema({
		envVarName: "BRAND_IMAGE_URL",
	}).optional(),
});

type EmailEnv = z.infer<typeof envSchema>;
let cachedEnv: EmailEnv | undefined;

function getEnv(): EmailEnv {
	if (cachedEnv === undefined) {
		cachedEnv = parseEnv(envSchema);
	}
	return cachedEnv;
}

export interface ResendConfig {
	apiKey: string;
	fromEmail: string;
}

/**
 * Returns Resend configuration if both API key and from address are set.
 * Returns null if not configured (email sending will throw).
 */
export function getResendConfig(): ResendConfig | null {
	const env = getEnv();
	const apiKey = env.RESEND_API_KEY;
	const fromEmail = env.RESEND_EMAIL_FROM;

	if (!(apiKey && fromEmail)) {
		return null;
	}

	return { apiKey, fromEmail };
}

export function getResendWebhookSecret(): string | undefined {
	return getEnv().RESEND_WEBHOOK_SECRET;
}

export function getBrandImageUrl(): string | undefined {
	return getEnv().BRAND_IMAGE_URL;
}
