import "server-only";

import { z } from "zod";
import { baseEnvSchema, parseEnv } from "@/modules/kernel/config/env-schema";
import { createProductionHttpsUrlSchema } from "@/modules/kernel/config/https-url-schema";
import {
	ConfigurationError,
	type E164PhoneNumber,
	e164PhoneNumberSchema,
} from "@/modules/kernel/domain";
import { asStripePriceId, type StripePriceId } from "../domain";
import {
	DEFAULT_CHECKOUT_SESSION_EXPIRY_HOURS,
	DEFAULT_INVITE_EXPIRY_DAYS,
	DEFAULT_TRIAL_DAYS,
	MAX_CHECKOUT_SESSION_EXPIRY_HOURS,
} from "./defaults";

const envSchema = baseEnvSchema.extend({
	STRIPE_SECRET_KEY: z.string().startsWith("sk_").optional(),
	STRIPE_WEBHOOK_SECRET: z.string().startsWith("whsec_").optional(),
	STRIPE_PUBLISHABLE_KEY: z.string().startsWith("pk_").optional(),
	STRIPE_PRICE_ID_STANDARD: z.string().min(1).optional(),
	STRIPE_PRICE_ID_PREMIUM: z.string().min(1).optional(),
	MEMBERSHIP_TRIAL_DAYS: z.coerce
		.number()
		.int()
		.min(0)
		.default(DEFAULT_TRIAL_DAYS),
	MEMBERSHIP_INVITE_EXPIRY_DAYS: z.coerce
		.number()
		.int()
		.min(0)
		.default(DEFAULT_INVITE_EXPIRY_DAYS),
	STRIPE_CHECKOUT_SESSION_EXPIRY_HOURS: z.coerce
		.number()
		.int()
		.min(1)
		.max(MAX_CHECKOUT_SESSION_EXPIRY_HOURS)
		.default(DEFAULT_CHECKOUT_SESSION_EXPIRY_HOURS),
	SEND_CHECKOUT_RECEIPT: z
		.enum(["true", "false"])
		.default("false")
		.transform((value) => value === "true"),
	TWILIO_WHATSAPP_FROM: e164PhoneNumberSchema,
	WHATSAPP_QR_CODE_URL: createProductionHttpsUrlSchema({
		envVarName: "WHATSAPP_QR_CODE_URL",
	}),
	WHATSAPP_REDIRECT_URL: createProductionHttpsUrlSchema({
		envVarName: "WHATSAPP_REDIRECT_URL",
	}),
	WHATSAPP_CHECKOUT_QR_CODE_URL: createProductionHttpsUrlSchema({
		envVarName: "WHATSAPP_CHECKOUT_QR_CODE_URL",
	}).optional(),
	WHATSAPP_CHECKOUT_REDIRECT_URL: createProductionHttpsUrlSchema({
		envVarName: "WHATSAPP_CHECKOUT_REDIRECT_URL",
	}).optional(),
});

const stripePriceIdSchema = z.string().min(1).transform(asStripePriceId);

const stripeConfigSchema = z.object({
	secretKey: z.string().min(1),
	webhookSecret: z.string().min(1),
	publishableKey: z.string().default(""),
	priceIdStandard: stripePriceIdSchema.nullable(),
	priceIdPremium: stripePriceIdSchema.nullable(),
});

type MembershipsEnv = z.infer<typeof envSchema>;
let cachedEnv: MembershipsEnv | undefined;

function getEnv(): MembershipsEnv {
	if (cachedEnv === undefined) {
		cachedEnv = parseEnv(envSchema);
	}
	return cachedEnv;
}

export interface StripeConfig {
	secretKey: string;
	webhookSecret: string;
	publishableKey: string;
	priceIdStandard: StripePriceId | null;
	priceIdPremium: StripePriceId | null;
}

export interface MembershipConfig {
	trialDays: number;
	inviteExpiryDays: number;
	checkoutSessionExpiryHours: number;
	sendCheckoutReceipt: boolean;
	whatsappNumber: E164PhoneNumber;
	whatsappQrCodeUrl: string;
	whatsappRedirectUrl: string;
	whatsappCheckoutQrCodeUrl: string;
	whatsappCheckoutRedirectUrl: string;
}

let cachedStripeConfig: StripeConfig | null = null;
let cachedMembershipConfig: MembershipConfig | null = null;

export function isStripeConfigured(): boolean {
	const env = getEnv();
	return Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET);
}

export function isMembershipConfigured(): boolean {
	const env = getEnv();
	return Boolean(
		isStripeConfigured() &&
			env.TWILIO_WHATSAPP_FROM &&
			env.WHATSAPP_QR_CODE_URL &&
			env.WHATSAPP_REDIRECT_URL,
	);
}

export function getStripeConfig(): StripeConfig | null {
	if (!isStripeConfigured()) {
		return null;
	}

	if (cachedStripeConfig) {
		return cachedStripeConfig;
	}

	const env = getEnv();
	cachedStripeConfig = stripeConfigSchema.parse({
		secretKey: env.STRIPE_SECRET_KEY,
		webhookSecret: env.STRIPE_WEBHOOK_SECRET,
		publishableKey: env.STRIPE_PUBLISHABLE_KEY,
		priceIdStandard: env.STRIPE_PRICE_ID_STANDARD ?? null,
		priceIdPremium: env.STRIPE_PRICE_ID_PREMIUM ?? null,
	});

	return cachedStripeConfig;
}

export function getStripeConfigOrThrow(): StripeConfig {
	const config = getStripeConfig();
	if (!config) {
		throw new ConfigurationError(
			"Stripe is not configured. Set STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET.",
			{ missingEnvVars: ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"] },
		);
	}
	return config;
}

function getMissingMembershipEnvVars(): string[] {
	const env = getEnv();
	const missingEnvVars: string[] = [];
	if (!env.TWILIO_WHATSAPP_FROM) {
		missingEnvVars.push("TWILIO_WHATSAPP_FROM");
	}
	if (!env.WHATSAPP_QR_CODE_URL) {
		missingEnvVars.push("WHATSAPP_QR_CODE_URL");
	}
	if (!env.WHATSAPP_REDIRECT_URL) {
		missingEnvVars.push("WHATSAPP_REDIRECT_URL");
	}
	return missingEnvVars;
}

export function getMembershipConfig(): MembershipConfig {
	if (cachedMembershipConfig) {
		return cachedMembershipConfig;
	}

	const missingEnvVars = getMissingMembershipEnvVars();
	if (missingEnvVars.length > 0) {
		throw new ConfigurationError(
			"Memberships require TWILIO_WHATSAPP_FROM, WHATSAPP_QR_CODE_URL, and WHATSAPP_REDIRECT_URL to be configured.",
			{ missingEnvVars },
		);
	}

	const env = getEnv();
	cachedMembershipConfig = {
		trialDays: env.MEMBERSHIP_TRIAL_DAYS,
		inviteExpiryDays: env.MEMBERSHIP_INVITE_EXPIRY_DAYS,
		checkoutSessionExpiryHours: env.STRIPE_CHECKOUT_SESSION_EXPIRY_HOURS,
		sendCheckoutReceipt: env.SEND_CHECKOUT_RECEIPT,
		whatsappNumber: env.TWILIO_WHATSAPP_FROM,
		whatsappQrCodeUrl: env.WHATSAPP_QR_CODE_URL,
		whatsappRedirectUrl: env.WHATSAPP_REDIRECT_URL,
		whatsappCheckoutQrCodeUrl:
			env.WHATSAPP_CHECKOUT_QR_CODE_URL ?? env.WHATSAPP_QR_CODE_URL,
		whatsappCheckoutRedirectUrl:
			env.WHATSAPP_CHECKOUT_REDIRECT_URL ?? env.WHATSAPP_REDIRECT_URL,
	};

	return cachedMembershipConfig;
}
