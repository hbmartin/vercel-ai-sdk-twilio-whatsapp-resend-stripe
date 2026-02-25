import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { ReadonlyCookieStore } from "@/modules/kernel/transport";
import {
	assertCsrf,
	getCsrfCookieName,
	getCsrfHeaderName,
	getCsrfTokenFromCookies,
	getOrCreateCsrfToken,
} from "@/modules/kernel/transport";

/**
 * Create a valid CSRF cookie value (token|hash) for testing.
 * This mirrors the internal format used by the CSRF module.
 */
function createTestCsrfCookie(token: string): string {
	const secret = process.env.CSRF_HMAC_KEY;
	if (!secret) {
		throw new Error("CSRF_HMAC_KEY must be set in test setup");
	}
	const hash = createHmac("sha256", secret).update(token).digest("base64url");
	return `${token}|${hash}`;
}

describe("csrf helpers", () => {
	it("creates a token and cookie when missing", () => {
		const request = new Request("http://localhost/api/test");
		const result = getOrCreateCsrfToken(request);

		expect(result.token).toBeDefined();
		expect(result.cookieHeader).toContain(getCsrfCookieName());
		// Cookie value should contain the token and a hash separated by | (URL-encoded as %7C)
		expect(result.cookieHeader).toContain("%7C");
	});

	it("reuses existing csrf token from valid cookie", () => {
		const token = "test-token-123";
		const cookieValue = createTestCsrfCookie(token);
		const request = new Request("http://localhost/api/test", {
			headers: {
				cookie: `${getCsrfCookieName()}=${cookieValue}`,
			},
		});

		const result = getOrCreateCsrfToken(request);

		expect(result.token).toBe(token);
		expect(result.cookieHeader).toBeUndefined();
	});

	it("creates new token when cookie hash is invalid (tampered)", () => {
		const token = "test-token-123";
		const tamperedCookie = `${token}|invalid-hash`;
		const request = new Request("http://localhost/api/test", {
			headers: {
				cookie: `${getCsrfCookieName()}=${tamperedCookie}`,
			},
		});

		const result = getOrCreateCsrfToken(request);

		// Should create a new token since the existing one is tampered
		expect(result.token).not.toBe(token);
		expect(result.cookieHeader).toBeDefined();
	});

	it("creates new token when cookie format is invalid", () => {
		const request = new Request("http://localhost/api/test", {
			headers: {
				cookie: `${getCsrfCookieName()}=invalid-no-separator`,
			},
		});

		const result = getOrCreateCsrfToken(request);

		expect(result.token).toBeDefined();
		expect(result.cookieHeader).toBeDefined();
	});

	it("rejects csrf validation when origin mismatches", () => {
		const token = "test-token-123";
		const cookieValue = createTestCsrfCookie(token);
		const request = new Request("http://localhost/api/test", {
			method: "POST",
			headers: {
				origin: "http://evil.example",
				cookie: `next-auth.session-token=session; ${getCsrfCookieName()}=${cookieValue}`,
				[getCsrfHeaderName()]: token,
			},
		});

		expect(() => assertCsrf(request)).toThrow("CSRF validation failed.");
	});

	it("rejects csrf validation for referer lookalike origin prefix", () => {
		const token = "test-token-123";
		const cookieValue = createTestCsrfCookie(token);
		const request = new Request("https://trusted.example/api/test", {
			method: "POST",
			headers: {
				referer: "https://trusted.example.attacker.tld/dashboard",
				cookie: `next-auth.session-token=session; ${getCsrfCookieName()}=${cookieValue}`,
				[getCsrfHeaderName()]: token,
			},
		});

		expect(() => assertCsrf(request)).toThrow("CSRF validation failed.");
	});

	it("accepts csrf validation when referer origin exactly matches", () => {
		const token = "test-token-123";
		const cookieValue = createTestCsrfCookie(token);
		const request = new Request("https://trusted.example/api/test", {
			method: "POST",
			headers: {
				referer: "https://trusted.example/dashboard?tab=overview",
				cookie: `next-auth.session-token=session; ${getCsrfCookieName()}=${cookieValue}`,
				[getCsrfHeaderName()]: token,
			},
		});

		expect(() => assertCsrf(request)).not.toThrow();
	});

	it("rejects csrf validation when referer is malformed", () => {
		const token = "test-token-123";
		const cookieValue = createTestCsrfCookie(token);
		const request = new Request("https://trusted.example/api/test", {
			method: "POST",
			headers: {
				referer: "%%%not-a-url%%%",
				cookie: `next-auth.session-token=session; ${getCsrfCookieName()}=${cookieValue}`,
				[getCsrfHeaderName()]: token,
			},
		});

		expect(() => assertCsrf(request)).toThrow("CSRF validation failed.");
	});

	it("rejects csrf validation when header token and cookie token differ", () => {
		const cookieToken = "cookie-token-123";
		const headerToken = "header-token-456";
		const cookieValue = createTestCsrfCookie(cookieToken);
		const request = new Request("http://localhost/api/test", {
			method: "POST",
			headers: {
				origin: "http://localhost",
				cookie: `next-auth.session-token=session; ${getCsrfCookieName()}=${cookieValue}`,
				[getCsrfHeaderName()]: headerToken,
			},
		});

		expect(() => assertCsrf(request)).toThrow("CSRF validation failed.");
	});

	it("rejects csrf validation when auth session cookie is missing", () => {
		const token = "test-token-123";
		const cookieValue = createTestCsrfCookie(token);
		const request = new Request("http://localhost/api/test", {
			method: "POST",
			headers: {
				origin: "http://localhost",
				cookie: `${getCsrfCookieName()}=${cookieValue}`,
				[getCsrfHeaderName()]: token,
			},
		});

		expect(() => assertCsrf(request)).toThrow("CSRF validation failed.");
	});

	it("rejects csrf validation when cookie is tampered", () => {
		const token = "test-token-123";
		const tamperedCookie = `${token}|tampered-hash`;
		const request = new Request("http://localhost/api/test", {
			method: "POST",
			headers: {
				origin: "http://localhost",
				cookie: `next-auth.session-token=session; ${getCsrfCookieName()}=${tamperedCookie}`,
				[getCsrfHeaderName()]: token,
			},
		});

		expect(() => assertCsrf(request)).toThrow("CSRF validation failed.");
	});

	it("accepts valid csrf headers and cookies", () => {
		const token = "test-token-123";
		const cookieValue = createTestCsrfCookie(token);
		const request = new Request("http://localhost/api/test", {
			method: "POST",
			headers: {
				origin: "http://localhost",
				cookie: `next-auth.session-token=session; ${getCsrfCookieName()}=${cookieValue}`,
				[getCsrfHeaderName()]: token,
			},
		});

		expect(() => assertCsrf(request)).not.toThrow();
	});

	describe("getCsrfTokenFromCookies", () => {
		it("returns existing token from valid cookie in store", () => {
			const existingToken = "existing-token-abc";
			const cookieValue = createTestCsrfCookie(existingToken);
			const mockCookieStore: ReadonlyCookieStore = {
				get: () => ({ value: cookieValue }),
			};

			const result = getCsrfTokenFromCookies(mockCookieStore);

			expect(result).toBe(existingToken);
		});

		it("returns undefined when no cookie exists", () => {
			const mockCookieStore: ReadonlyCookieStore = {
				get: () => undefined,
			};

			const result = getCsrfTokenFromCookies(mockCookieStore);

			expect(result).toBeUndefined();
		});

		it("returns undefined when cookie is tampered", () => {
			const mockCookieStore: ReadonlyCookieStore = {
				get: () => ({ value: "token|invalid-hash" }),
			};

			const result = getCsrfTokenFromCookies(mockCookieStore);

			expect(result).toBeUndefined();
		});

		it("returns undefined when cookie format is invalid", () => {
			const mockCookieStore: ReadonlyCookieStore = {
				get: () => ({ value: "no-separator-token" }),
			};

			const result = getCsrfTokenFromCookies(mockCookieStore);

			expect(result).toBeUndefined();
		});
	});
});
