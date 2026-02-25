import { z } from "zod";
import { ConfigurationError } from "@/modules/kernel/domain";
import { baseEnvSchema, parseEnv } from "./env-schema";
import { isTestEnvironment, nodeEnv } from "./environment";

const envSchema = baseEnvSchema.extend({
	APP_DOMAIN: z.string().optional(),
});

const env = parseEnv(envSchema);
const isTestLike = isTestEnvironment || nodeEnv === "test";
const shouldEnforce = env.SKIP_ENV_VALIDATION !== "true" && !isTestLike;

export function getAppUrl(): string {
	// Note that VERCEL*_URL is misleading it is only the domain
	// https://vercel.com/docs/environment-variables/system-environment-variables#VERCEL_PROJECT_PRODUCTION_URL
	const domain =
		env.APP_DOMAIN ?? env.VERCEL_PROJECT_PRODUCTION_URL ?? env.VERCEL_URL;
	if (!domain) {
		if (shouldEnforce) {
			throw new ConfigurationError(
				"Missing required APP_DOMAIN configuration. Set this environment variable for absolute links.",
				{ missingEnvVars: ["APP_DOMAIN"] },
			);
		}
		return "http://localhost:3000";
	}

	return `https://${domain}`;
}
