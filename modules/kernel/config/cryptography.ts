import { z } from "zod";
import { ConfigurationError } from "@/modules/kernel/domain";
import { baseEnvSchema, parseEnv } from "./env-schema";

const DEFAULT_PASSWORD_BCRYPT_COST = 10;
const DEFAULT_TOTP_DIGITS = 6;
const DEFAULT_TOTP_PERIOD_SECONDS = 30;
const DEFAULT_TOTP_SECRET_BYTES = 20;
const DEFAULT_TOTP_WINDOW = 1;

const TotpAlgorithmSchema = z.enum(["SHA1", "SHA256", "SHA512"]);
const PasswordHasherAlgorithmSchema = z.enum(["bcrypt"]);
const KeyVersionSchema = z.string().regex(/^v[0-9]+$/);

export type TotpAlgorithm = z.infer<typeof TotpAlgorithmSchema>;

const envSchema = baseEnvSchema.extend({
	CSRF_HMAC_KEY: z.string().min(1),
	TOTP_ENCRYPTION_KEY: z.string().min(1),
	TOTP_ENCRYPTION_KEY_VERSION: KeyVersionSchema.optional(),
	PASSWORD_HASHER_ALGORITHM: PasswordHasherAlgorithmSchema.optional(),
	PASSWORD_BCRYPT_COST: z.coerce.number().int().min(4).max(31).optional(),
	TOTP_PRIMARY_ALGORITHM: TotpAlgorithmSchema.optional(),
	TOTP_ACCEPTED_ALGORITHMS: z.string().optional(),
	TOTP_DIGITS: z.coerce.number().int().min(6).max(8).optional(),
	TOTP_PERIOD_SECONDS: z.coerce.number().int().min(15).max(120).optional(),
	TOTP_SECRET_BYTES: z.coerce.number().int().min(20).max(64).optional(),
	TOTP_WINDOW: z.coerce.number().int().min(0).max(4).optional(),
});

const env = parseEnv(envSchema);

function parseTotpAcceptedAlgorithms(
	rawAcceptedAlgorithms: string | undefined,
	primaryAlgorithm: TotpAlgorithm,
): readonly TotpAlgorithm[] {
	if (!rawAcceptedAlgorithms) {
		return primaryAlgorithm === "SHA1"
			? [primaryAlgorithm]
			: [primaryAlgorithm, "SHA1"];
	}

	const acceptedAlgorithms = rawAcceptedAlgorithms
		.split(",")
		.map((value) => value.trim())
		.filter(Boolean);

	const uniqueAlgorithms = new Set<TotpAlgorithm>([primaryAlgorithm]);

	for (const value of acceptedAlgorithms) {
		const parsed = TotpAlgorithmSchema.safeParse(value);
		if (!parsed.success) {
			throw new ConfigurationError(
				`Invalid TOTP_ACCEPTED_ALGORITHMS value: ${value}`,
			);
		}
		uniqueAlgorithms.add(parsed.data);
	}

	return Array.from(uniqueAlgorithms);
}

export interface PasswordHasherPolicy {
	algorithm: "bcrypt";
	bcryptCost: number;
}

export interface TotpPolicy {
	primaryAlgorithm: TotpAlgorithm;
	acceptedAlgorithms: readonly TotpAlgorithm[];
	digits: number;
	periodSeconds: number;
	secretBytes: number;
	window: number;
}

let cachedPasswordHasherPolicy: PasswordHasherPolicy | null = null;
let cachedTotpPolicy: TotpPolicy | null = null;

export function getCsrfHmacKey(): string {
	return env.CSRF_HMAC_KEY;
}

export function getTotpEncryptionKey(): string {
	return env.TOTP_ENCRYPTION_KEY;
}

export function getTotpEncryptionKeyVersion(): string {
	return env.TOTP_ENCRYPTION_KEY_VERSION ?? "v1";
}

export function getPasswordHasherPolicy(): PasswordHasherPolicy {
	if (cachedPasswordHasherPolicy) {
		return cachedPasswordHasherPolicy;
	}

	const algorithm = env.PASSWORD_HASHER_ALGORITHM ?? "bcrypt";
	cachedPasswordHasherPolicy = {
		algorithm,
		bcryptCost: env.PASSWORD_BCRYPT_COST ?? DEFAULT_PASSWORD_BCRYPT_COST,
	};

	return cachedPasswordHasherPolicy;
}

export function getTotpPolicy(): TotpPolicy {
	if (cachedTotpPolicy) {
		return cachedTotpPolicy;
	}

	const primaryAlgorithm = env.TOTP_PRIMARY_ALGORITHM ?? "SHA256";
	cachedTotpPolicy = {
		primaryAlgorithm,
		acceptedAlgorithms: parseTotpAcceptedAlgorithms(
			env.TOTP_ACCEPTED_ALGORITHMS,
			primaryAlgorithm,
		),
		digits: env.TOTP_DIGITS ?? DEFAULT_TOTP_DIGITS,
		periodSeconds: env.TOTP_PERIOD_SECONDS ?? DEFAULT_TOTP_PERIOD_SECONDS,
		secretBytes: env.TOTP_SECRET_BYTES ?? DEFAULT_TOTP_SECRET_BYTES,
		window: env.TOTP_WINDOW ?? DEFAULT_TOTP_WINDOW,
	};

	return cachedTotpPolicy;
}
