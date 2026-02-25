import * as OTPAuth from "otpauth";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NormalizedEmail } from "@/modules/kernel";
import {
	buildTotpUri,
	createTotpSecret,
	validateTotpToken,
} from "@/modules/users/infrastructure/totp/totp-authenticator";

const BASE32_CHARS = /^[A-Z2-7]+$/;
const BASE32_LENGTH_FOR_20_BYTES = 32;

describe("totp-authenticator", () => {
	describe("createTotpSecret", () => {
		it("returns a base32 string of the expected length for a 20-byte secret", () => {
			const secret = createTotpSecret();

			expect(secret).toMatch(BASE32_CHARS);
			expect(secret).toHaveLength(BASE32_LENGTH_FOR_20_BYTES);
		});

		it("produces different secrets on successive calls", () => {
			const secrets = new Set(
				Array.from({ length: 10 }, () => createTotpSecret()),
			);

			expect(secrets.size).toBe(10);
		});
	});

	describe("buildTotpUri", () => {
		it("produces a valid otpauth:// URI", () => {
			const secret = createTotpSecret();
			const email = "alice@example.com" as NormalizedEmail;

			const uri = buildTotpUri({ email, secret });

			expect(uri).toContain("otpauth://totp/");
			expect(uri).toContain(encodeURIComponent(email));
			expect(uri).toContain(`secret=${secret}`);
		});

		it("includes the issuer parameter", () => {
			const secret = createTotpSecret();
			const uri = buildTotpUri({
				email: "bob@example.com" as NormalizedEmail,
				secret,
			});

			expect(uri).toMatch(/issuer=/);
		});

		it("uses SHA256 for new enrollment URIs by default", () => {
			const secret = createTotpSecret();
			const uri = buildTotpUri({
				email: "sha256@example.com" as NormalizedEmail,
				secret,
			});

			expect(uri).toContain("algorithm=SHA256");
		});

		it("can be parsed back by otpauth library", () => {
			const secret = createTotpSecret();
			const email = "carol@example.com" as NormalizedEmail;

			const uri = buildTotpUri({ email, secret });
			const parsed = OTPAuth.URI.parse(uri);

			expect(parsed).toBeInstanceOf(OTPAuth.TOTP);
			expect((parsed as OTPAuth.TOTP).secret.base32).toBe(secret);
			expect(parsed.label).toBe(email);
		});
	});

	describe("validateTotpToken", () => {
		const secret = createTotpSecret();
		const PERIOD_MS = 30_000;

		function generateTokenAt(params: {
			timeMs: number;
			algorithm: "SHA1" | "SHA256";
		}): string {
			const totp = new OTPAuth.TOTP({
				issuer: "coolhaus",
				algorithm: params.algorithm,
				digits: 6,
				period: 30,
				secret: OTPAuth.Secret.fromBase32(secret),
			});
			return totp.generate({ timestamp: params.timeMs });
		}

		beforeEach(() => {
			vi.useFakeTimers();
			vi.setSystemTime(new Date("2026-01-15T12:00:00Z"));
		});

		afterEach(() => {
			vi.useRealTimers();
		});

		it("accepts a token generated for the current period", () => {
			const now = Date.now();
			const token = generateTokenAt({ timeMs: now, algorithm: "SHA256" });

			expect(validateTotpToken({ secret, token })).toBe(true);
		});

		it("accepts a SHA1 token for backward compatibility", () => {
			const now = Date.now();
			const token = generateTokenAt({ timeMs: now, algorithm: "SHA1" });

			expect(validateTotpToken({ secret, token })).toBe(true);
		});

		it("accepts a token one step behind (window=1)", () => {
			const now = Date.now();
			const pastToken = generateTokenAt({
				timeMs: now - PERIOD_MS,
				algorithm: "SHA256",
			});

			expect(validateTotpToken({ secret, token: pastToken })).toBe(true);
		});

		it("accepts a token one step ahead (window=1)", () => {
			const now = Date.now();
			const futureToken = generateTokenAt({
				timeMs: now + PERIOD_MS,
				algorithm: "SHA256",
			});

			expect(validateTotpToken({ secret, token: futureToken })).toBe(true);
		});

		it("rejects a token two steps behind (outside window)", () => {
			const now = Date.now();
			const oldToken = generateTokenAt({
				timeMs: now - 2 * PERIOD_MS,
				algorithm: "SHA256",
			});

			expect(validateTotpToken({ secret, token: oldToken })).toBe(false);
		});

		it("rejects a token two steps ahead (outside window)", () => {
			const now = Date.now();
			const farFutureToken = generateTokenAt({
				timeMs: now + 2 * PERIOD_MS,
				algorithm: "SHA256",
			});

			expect(validateTotpToken({ secret, token: farFutureToken })).toBe(false);
		});

		it("rejects a completely wrong token", () => {
			expect(validateTotpToken({ secret, token: "000000" })).toBe(false);
		});
	});
});
