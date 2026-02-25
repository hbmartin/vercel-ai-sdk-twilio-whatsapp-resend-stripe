import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("modules/kernel/config/cryptography", () => {
	beforeEach(() => {
		vi.resetModules();
		vi.unstubAllEnvs();
	});

	afterEach(() => {
		vi.unstubAllEnvs();
		delete process.env.CSRF_HMAC_KEY;
		delete process.env.TOTP_ENCRYPTION_KEY;
		delete process.env.TOTP_ENCRYPTION_KEY_VERSION;
		delete process.env.PASSWORD_BCRYPT_COST;
		delete process.env.TOTP_PRIMARY_ALGORITHM;
		delete process.env.TOTP_ACCEPTED_ALGORITHMS;
		delete process.env.TOTP_DIGITS;
		delete process.env.TOTP_PERIOD_SECONDS;
		delete process.env.TOTP_SECRET_BYTES;
		delete process.env.TOTP_WINDOW;
	});

	it("returns configured secrets", async () => {
		process.env.NODE_ENV = "test";
		process.env.CSRF_HMAC_KEY = "csrf-key";
		process.env.TOTP_ENCRYPTION_KEY = "totp-key";

		const { getCsrfHmacKey, getTotpEncryptionKey } = await import(
			"@/modules/kernel/config/cryptography"
		);

		expect(getCsrfHmacKey()).toBe("csrf-key");
		expect(getTotpEncryptionKey()).toBe("totp-key");
	});

	it("throws when required key env vars are missing", async () => {
		process.env.NODE_ENV = "test";
		delete process.env.CSRF_HMAC_KEY;
		delete process.env.TOTP_ENCRYPTION_KEY;

		await expect(
			import("@/modules/kernel/config/cryptography"),
		).rejects.toThrow(
			/Invalid environment configuration: .*CSRF_HMAC_KEY.*TOTP_ENCRYPTION_KEY/,
		);
	});

	it("throws when one required key env var is missing", async () => {
		process.env.NODE_ENV = "test";
		process.env.CSRF_HMAC_KEY = "csrf-key";
		delete process.env.TOTP_ENCRYPTION_KEY;

		await expect(
			import("@/modules/kernel/config/cryptography"),
		).rejects.toThrow(
			/Invalid environment configuration: .*TOTP_ENCRYPTION_KEY/,
		);
	});

	it("throws for invalid TOTP accepted algorithm value", async () => {
		process.env.NODE_ENV = "test";
		process.env.CSRF_HMAC_KEY = "csrf-key";
		process.env.TOTP_ENCRYPTION_KEY = "totp-key";
		process.env.TOTP_ACCEPTED_ALGORITHMS = "SHA3";

		const { getTotpPolicy } = await import(
			"@/modules/kernel/config/cryptography"
		);

		expect(() => getTotpPolicy()).toThrow(
			"Invalid TOTP_ACCEPTED_ALGORITHMS value: SHA3",
		);
	});

	it("builds default TOTP policy with SHA256 primary and SHA1 compatibility", async () => {
		process.env.NODE_ENV = "test";
		process.env.CSRF_HMAC_KEY = "csrf-key";
		process.env.TOTP_ENCRYPTION_KEY = "totp-key";
		delete process.env.TOTP_PRIMARY_ALGORITHM;
		delete process.env.TOTP_ACCEPTED_ALGORITHMS;

		const { getTotpPolicy } = await import(
			"@/modules/kernel/config/cryptography"
		);
		const policy = getTotpPolicy();

		expect(policy.primaryAlgorithm).toBe("SHA256");
		expect(policy.acceptedAlgorithms).toEqual(["SHA256", "SHA1"]);
		expect(policy.digits).toBe(6);
		expect(policy.periodSeconds).toBe(30);
		expect(policy.secretBytes).toBe(20);
		expect(policy.window).toBe(1);
	});

	it("parses custom TOTP accepted algorithms", async () => {
		process.env.NODE_ENV = "test";
		process.env.CSRF_HMAC_KEY = "csrf-key";
		process.env.TOTP_ENCRYPTION_KEY = "totp-key";
		process.env.TOTP_PRIMARY_ALGORITHM = "SHA512";
		process.env.TOTP_ACCEPTED_ALGORITHMS = "SHA256,SHA1";

		const { getTotpPolicy } = await import(
			"@/modules/kernel/config/cryptography"
		);
		const policy = getTotpPolicy();

		expect(policy.primaryAlgorithm).toBe("SHA512");
		expect(policy.acceptedAlgorithms).toEqual(["SHA512", "SHA256", "SHA1"]);
	});

	it("returns password hasher policy with configurable cost", async () => {
		process.env.NODE_ENV = "test";
		process.env.CSRF_HMAC_KEY = "csrf-key";
		process.env.TOTP_ENCRYPTION_KEY = "totp-key";
		process.env.PASSWORD_BCRYPT_COST = "12";

		const { getPasswordHasherPolicy } = await import(
			"@/modules/kernel/config/cryptography"
		);
		const policy = getPasswordHasherPolicy();

		expect(policy).toEqual({
			algorithm: "bcrypt",
			bcryptCost: 12,
		});
	});
});
