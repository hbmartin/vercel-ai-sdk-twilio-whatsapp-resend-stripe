import {
	createCipheriv,
	createDecipheriv,
	hkdfSync,
	randomBytes,
} from "node:crypto";
import {
	getTotpEncryptionKey,
	getTotpEncryptionKeyVersion,
} from "@/modules/kernel/config/cryptography";
import { ConfigurationError } from "@/modules/kernel/domain";
import { createLogger } from "@/modules/kernel/observability";

// Empty salt is acceptable here because the input keying material (TOTP_ENCRYPTION_KEY)
// is a cryptographically random secret, not a passphrase or low-entropy input.
const HKDF_SALT = "";

function resolveEncryptionKey(version: string): Buffer {
	const encryptionKeyMaterial = getTotpEncryptionKey();
	return Buffer.from(
		hkdfSync(
			"sha256",
			encryptionKeyMaterial,
			HKDF_SALT,
			`totp-encryption-key:${version}`,
			32,
		),
	);
}

function resolveLegacyEncryptionKey(): Buffer {
	const encryptionKeyMaterial = getTotpEncryptionKey();
	return Buffer.from(
		hkdfSync(
			"sha256",
			encryptionKeyMaterial,
			HKDF_SALT,
			"totp-encryption-key:legacy",
			32,
		),
	);
}

const logger = createLogger("totp-crypto");

function decryptWithKey(params: {
	ivEncoded: string;
	tagEncoded: string;
	payloadEncoded: string;
	key: Buffer;
}): string | null {
	try {
		const decipher = createDecipheriv(
			"aes-256-gcm",
			params.key,
			Buffer.from(params.ivEncoded, "base64"),
		);
		decipher.setAuthTag(Buffer.from(params.tagEncoded, "base64"));
		const decrypted = Buffer.concat([
			decipher.update(Buffer.from(params.payloadEncoded, "base64")),
			decipher.final(),
		]);
		return decrypted.toString("utf8");
	} catch (error) {
		logger.debug({
			event: "decryptWithKey.failed",
			error: error instanceof Error ? error.message : String(error),
			details: {
				ivEncoded: params.ivEncoded,
				tagEncoded: params.tagEncoded,
				stack: error instanceof Error ? error.stack : undefined,
			},
		});
		return null;
	}
}

export function encryptTotpSecret(secret: string): string {
	const iv = randomBytes(12);
	const keyVersion = getTotpEncryptionKeyVersion();
	const key = resolveEncryptionKey(keyVersion);
	const cipher = createCipheriv("aes-256-gcm", key, iv);
	const encrypted = Buffer.concat([
		cipher.update(secret, "utf8"),
		cipher.final(),
	]);
	const tag = cipher.getAuthTag();
	return `${keyVersion}.${iv.toString("base64")}.${tag.toString("base64")}.${encrypted.toString("base64")}`;
}

export function decryptTotpSecret(encryptedSecret: string): string | null {
	const parts = encryptedSecret.split(".");
	if (parts.length !== 3 && parts.length !== 4) {
		return null;
	}

	try {
		if (parts.length === 4) {
			const [version, ivEncoded, tagEncoded, payloadEncoded] = parts;
			if (!(version && ivEncoded && tagEncoded && payloadEncoded)) {
				return null;
			}
			return decryptWithKey({
				ivEncoded,
				tagEncoded,
				payloadEncoded,
				key: resolveEncryptionKey(version),
			});
		}

		const [ivEncoded, tagEncoded, payloadEncoded] = parts;
		if (!(ivEncoded && tagEncoded && payloadEncoded)) {
			return null;
		}
		return decryptWithKey({
			ivEncoded,
			tagEncoded,
			payloadEncoded,
			key: resolveLegacyEncryptionKey(),
		});
	} catch (error) {
		if (error instanceof ConfigurationError) {
			throw error;
		}
		return null;
	}
}
