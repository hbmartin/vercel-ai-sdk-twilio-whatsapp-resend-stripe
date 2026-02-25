import "server-only";

import { z } from "zod";
import { getAppUrl } from "@/modules/kernel/config/app-url";
import { baseEnvSchema, parseEnv } from "@/modules/kernel/config/env-schema";
import {
	isTestEnvironment,
	nodeEnv,
} from "@/modules/kernel/config/environment";
import { createProductionHttpsUrlSchema } from "@/modules/kernel/config/https-url-schema";
import {
	ConfigurationError,
	type E164PhoneNumber,
	e164PhoneNumberSchema,
} from "@/modules/kernel/domain";
import { WEBHOOK_LIMITS } from "./limits";

const envSchema = baseEnvSchema.extend({
	TWILIO_ACCOUNT_SID: z.string().min(1).optional(),
	TWILIO_AUTH_TOKEN: z.string().min(1).optional(),
	TWILIO_WHATSAPP_WEBHOOK_URL: createProductionHttpsUrlSchema({
		envVarName: "TWILIO_WHATSAPP_WEBHOOK_URL",
	}).optional(),
	TWILIO_MESSAGING_SERVICE_SID: z.string().min(1).optional(),
	TWILIO_WHATSAPP_FROM: e164PhoneNumberSchema,
	TWILIO_CONVERSATIONS_AGENT_IDENTITY: z.string().min(1).optional(),
	TWILIO_WHATSAPP_BUTTONS_CONTENT_SID: z.string().min(1).optional(),
	TWILIO_WHATSAPP_STATUS_CALLBACK_URL: createProductionHttpsUrlSchema({
		envVarName: "TWILIO_WHATSAPP_STATUS_CALLBACK_URL",
	}).optional(),
});

type TwilioEnv = z.infer<typeof envSchema>;
let cachedEnv: TwilioEnv | undefined;

function getEnv(): TwilioEnv {
	if (cachedEnv === undefined) {
		cachedEnv = parseEnv(envSchema);
	}
	return cachedEnv;
}

function shouldEnforceValidation(): boolean {
	const env = getEnv();
	const isTestLike = isTestEnvironment || nodeEnv === "test";
	return env.SKIP_ENV_VALIDATION !== "true" && !isTestLike;
}

const TRAILING_SLASH_REGEX = /\/$/;

export interface TwilioConfig {
	accountSid: string;
	authToken: string;
	whatsappWebhookUrl: string;
	statusCallbackUrl: string;
	messagingServiceSid: string | null;
	whatsappFrom: E164PhoneNumber;
	whatsappButtonsContentSid: string | null;
	hasSender: boolean;
}

let cachedTwilioConfig: TwilioConfig | null = null;

function validateTwilioCredentials(params: {
	accountSid: string | undefined;
	authToken: string | undefined;
	enforce?: boolean;
}): { accountSid: string; authToken: string } {
	const { accountSid, authToken, enforce = false } = params;

	if (accountSid && authToken) {
		return { accountSid, authToken };
	}

	if (!enforce) {
		return { accountSid: accountSid ?? "", authToken: authToken ?? "" };
	}

	const missing: string[] = [];
	if (!accountSid) {
		missing.push("TWILIO_ACCOUNT_SID");
	}
	if (!authToken) {
		missing.push("TWILIO_AUTH_TOKEN");
	}
	throw new ConfigurationError(
		`Missing required Twilio configuration: ${missing.join(", ")}. ` +
			"Set these environment variables or check your test setup.",
		{ missingEnvVars: missing },
	);
}

function resolveWhatsAppWebhookUrl(): string {
	const url =
		getEnv().TWILIO_WHATSAPP_WEBHOOK_URL ?? `${getAppUrl()}/api/whatsapp`;
	return appendRetryFragment(url);
}

function resolveStatusCallbackUrl(webhookUrl: string): string {
	const baseWebhookUrl = stripFragment(webhookUrl).replace(
		TRAILING_SLASH_REGEX,
		"",
	);
	const resolved =
		getEnv().TWILIO_WHATSAPP_STATUS_CALLBACK_URL ?? `${baseWebhookUrl}/status`;
	return appendRetryFragment(resolved);
}

function stripFragment(url: string): string {
	return url.split("#")[0] ?? url;
}

function appendRetryFragment(url: string): string {
	const baseUrl = stripFragment(url);
	return `${baseUrl}#rc=${WEBHOOK_LIMITS.twilioWebhookRetryCount}`;
}

export function getTwilioConfig(): TwilioConfig {
	if (cachedTwilioConfig) {
		return cachedTwilioConfig;
	}

	const env = getEnv();
	const { accountSid, authToken } = validateTwilioCredentials({
		accountSid: env.TWILIO_ACCOUNT_SID,
		authToken: env.TWILIO_AUTH_TOKEN,
		enforce: shouldEnforceValidation(),
	});

	const whatsappWebhookUrl = resolveWhatsAppWebhookUrl();
	const statusCallbackUrl = resolveStatusCallbackUrl(whatsappWebhookUrl);

	cachedTwilioConfig = {
		accountSid,
		authToken,
		whatsappWebhookUrl,
		statusCallbackUrl,
		messagingServiceSid: env.TWILIO_MESSAGING_SERVICE_SID ?? null,
		whatsappFrom: env.TWILIO_WHATSAPP_FROM,
		whatsappButtonsContentSid: env.TWILIO_WHATSAPP_BUTTONS_CONTENT_SID ?? null,
		hasSender: true,
	};

	return cachedTwilioConfig;
}
