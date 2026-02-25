import * as OTPAuth from "otpauth";
import { brandName } from "@/modules/branding";
import type { NormalizedEmail } from "@/modules/kernel";
import {
	getTotpPolicy,
	type TotpAlgorithm,
} from "@/modules/kernel/config/cryptography";

const issuerName = brandName ?? "chatbot";
const totpPolicy = getTotpPolicy();

const TOTP_CONFIG = {
	issuer: issuerName,
	digits: totpPolicy.digits,
	period: totpPolicy.periodSeconds,
} as const;

function createTotp(params: {
	label: string;
	secret: string;
	algorithm: TotpAlgorithm;
}) {
	return new OTPAuth.TOTP({
		...TOTP_CONFIG,
		algorithm: params.algorithm,
		label: params.label,
		secret: OTPAuth.Secret.fromBase32(params.secret),
	});
}

export function createTotpSecret(): string {
	const secret = new OTPAuth.Secret({ size: totpPolicy.secretBytes });
	return secret.base32;
}

export function buildTotpUri(params: {
	email: NormalizedEmail;
	secret: string;
}): string {
	return createTotp({
		label: params.email,
		secret: params.secret,
		algorithm: totpPolicy.primaryAlgorithm,
	}).toString();
}

export function validateTotpToken(params: {
	secret: string;
	token: string;
}): boolean {
	return validateTotpTokenDelta(params) !== null;
}

export function validateTotpTokenDelta(params: {
	secret: string;
	token: string;
}): number | null {
	for (const algorithm of totpPolicy.acceptedAlgorithms) {
		const totp = createTotp({
			label: issuerName,
			secret: params.secret,
			algorithm,
		});
		const delta = totp.validate({
			token: params.token,
			window: totpPolicy.window,
		});
		if (delta !== null) {
			return delta;
		}
	}
	return null;
}
