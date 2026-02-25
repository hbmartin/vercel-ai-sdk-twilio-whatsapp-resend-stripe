import { createCipheriv, hkdfSync, randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockDebug = vi.fn();
vi.mock("@/modules/kernel/observability", () => ({
	createLogger: () => ({ debug: mockDebug }),
}));

function createLegacyEncryptedSecret(params: {
	secret: string;
	encryptionKey: string;
}): string {
	const iv = randomBytes(12);
	const key = Buffer.from(
		hkdfSync(
			"sha256",
			params.encryptionKey,
			"",
			"totp-encryption-key:legacy",
			32,
		),
	);
	const cipher = createCipheriv("aes-256-gcm", key, iv);
	const encrypted = Buffer.concat([
		cipher.update(params.secret, "utf8"),
		cipher.final(),
	]);
	const tag = cipher.getAuthTag();

	return `${iv.toString("base64")}.${tag.toString("base64")}.${encrypted.toString("base64")}`;
}

describe("totp-crypto", () => {
	beforeEach(() => {
		vi.resetModules();
		vi.unstubAllEnvs();
		mockDebug.mockClear();
		process.env.NODE_ENV = "test";
		process.env.TOTP_ENCRYPTION_KEY = "test-key-material";
		process.env.TOTP_ENCRYPTION_KEY_VERSION = "v1";
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("encrypts and decrypts using versioned payload format", async () => {
		const { decryptTotpSecret, encryptTotpSecret } = await import(
			"@/modules/users/infrastructure/totp/totp-crypto"
		);
		const secret = "BASE32SECRET";

		const encrypted = encryptTotpSecret(secret);
		const decrypted = decryptTotpSecret(encrypted);

		expect(encrypted.startsWith("v1.")).toBe(true);
		expect(decrypted).toBe(secret);
	});

	it("decrypts legacy unversioned payloads for backward compatibility", async () => {
		const { decryptTotpSecret } = await import(
			"@/modules/users/infrastructure/totp/totp-crypto"
		);
		const encrypted = createLegacyEncryptedSecret({
			secret: "LEGACYSECRET",
			encryptionKey: "test-key-material",
		});

		const decrypted = decryptTotpSecret(encrypted);

		expect(decrypted).toBe("LEGACYSECRET");
	});

	it("returns null for invalid payload format", async () => {
		const { decryptTotpSecret } = await import(
			"@/modules/users/infrastructure/totp/totp-crypto"
		);

		expect(decryptTotpSecret("invalid-payload")).toBeNull();
	});

	it("returns null for tampered payloads", async () => {
		const { decryptTotpSecret, encryptTotpSecret } = await import(
			"@/modules/users/infrastructure/totp/totp-crypto"
		);
		const encrypted = encryptTotpSecret("SECRET");
		const tampered = `${encrypted.slice(0, -4)}ABCD`;

		expect(decryptTotpSecret(tampered)).toBeNull();
	});

	it("logs debug message with non-sensitive context on decryption failure", async () => {
		const { decryptTotpSecret, encryptTotpSecret } = await import(
			"@/modules/users/infrastructure/totp/totp-crypto"
		);
		const encrypted = encryptTotpSecret("SECRET");
		const parts = encrypted.split(".");
		const tampered = `${parts[0]}.${parts[1]}.${parts[2]}.${parts[3]?.slice(0, -4)}ABCD`;

		decryptTotpSecret(tampered);

		expect(mockDebug).toHaveBeenCalledOnce();
		expect(mockDebug).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "decryptWithKey.failed",
				error: expect.any(String),
				details: expect.objectContaining({
					ivEncoded: parts[1],
					tagEncoded: parts[2],
				}),
			}),
		);
		const loggedFields = mockDebug.mock.calls[0][0];
		expect(loggedFields.details).not.toHaveProperty("payloadEncoded");
		expect(loggedFields.details).not.toHaveProperty("key");
	});
});
