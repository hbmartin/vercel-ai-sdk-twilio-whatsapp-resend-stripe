import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { getCsrfHmacKey } from "@/modules/kernel/config/cryptography";
import { isProductionEnvironment } from "@/modules/kernel/config/environment";
import { CsrfValidationError } from "@/modules/kernel/domain";

import { CSRF_HEADER_NAME } from "./csrf-constants";

const CSRF_COOKIE_NAME = isProductionEnvironment
	? "__Host-admin-csrf"
	: "admin-csrf";
const CSRF_TOKEN_BYTES = 32;
const CSRF_MAX_AGE_SECONDS = 60 * 60;

const CSRF_COOKIE_OPTIONS = {
	path: "/",
	maxAge: CSRF_MAX_AGE_SECONDS,
	sameSite: "lax" as const,
	secure: isProductionEnvironment,
	httpOnly: true,
};

function getCsrfSecret(): string {
	return getCsrfHmacKey();
}

/**
 * Create an HMAC hash of the token using the secret.
 * This allows us to verify the cookie wasn't tampered with.
 */
function hashToken(token: string): string {
	return createHmac("sha256", getCsrfSecret())
		.update(token)
		.digest("base64url");
}

/**
 * Timing-safe string comparison to prevent timing attacks.
 */
function safeCompare(a: string, b: string): boolean {
	if (a.length !== b.length) {
		return false;
	}
	return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

/**
 * Parse a CSRF cookie value in the format "token|hash".
 * Verifies the hash matches the token to detect tampering.
 * Returns the token if valid, null if invalid or tampered.
 */
function parseCsrfCookie(cookieValue: string): string | null {
	const separatorIndex = cookieValue.indexOf("|");
	if (separatorIndex === -1) {
		return null;
	}

	const token = cookieValue.slice(0, separatorIndex);
	const hash = cookieValue.slice(separatorIndex + 1);

	if (!(token && hash)) {
		return null;
	}

	const expectedHash = hashToken(token);
	if (!safeCompare(hash, expectedHash)) {
		return null;
	}

	return token;
}

/**
 * Create a CSRF cookie value in the format "token|hash".
 * The hash allows server-side verification that the cookie wasn't tampered with.
 */
function createCsrfCookieValue(token: string): string {
	const hash = hashToken(token);
	return `${token}|${hash}`;
}

const AUTH_COOKIE_NAMES = [
	"__Host-authjs.session-token",
	"__Secure-authjs.session-token",
	"authjs.session-token",
	"__Host-next-auth.session-token",
	"__Secure-next-auth.session-token",
	"next-auth.session-token",
];

interface CookieOptions {
	path?: string | undefined;
	maxAge?: number | undefined;
	sameSite?: "lax" | "strict" | "none" | undefined;
	secure?: boolean | undefined;
	httpOnly?: boolean | undefined;
}

function serializeCookie(
	name: string,
	value: string,
	options: CookieOptions = {},
): string {
	const segments = [`${name}=${encodeURIComponent(value)}`];

	if (options.path) {
		segments.push(`Path=${options.path}`);
	}
	if (options.maxAge !== undefined) {
		segments.push(`Max-Age=${options.maxAge}`);
	}
	if (options.sameSite) {
		segments.push(`SameSite=${options.sameSite}`);
	}
	if (options.secure) {
		segments.push("Secure");
	}
	if (options.httpOnly) {
		segments.push("HttpOnly");
	}

	return segments.join("; ");
}

function parseCookieHeader(header: string): Record<string, string> {
	const cookies: Record<string, string> = {};

	for (const part of header.split(";")) {
		const [name, ...rest] = part.trim().split("=");
		if (!name) {
			continue;
		}
		cookies[name] = decodeURIComponent(rest.join("="));
	}

	return cookies;
}

export function getCsrfCookieName(): string {
	return CSRF_COOKIE_NAME;
}

export function getCsrfHeaderName(): string {
	return CSRF_HEADER_NAME;
}

export function createCsrfToken(): string {
	return randomBytes(CSRF_TOKEN_BYTES).toString("base64url");
}

export function getCookieValue(request: Request, name: string): string | null {
	const header = request.headers.get("cookie");
	if (!header) {
		return null;
	}
	const cookies = parseCookieHeader(header);
	return cookies[name] ?? null;
}

export function hasAuthSessionCookie(request: Request): boolean {
	return AUTH_COOKIE_NAMES.some(
		(name) => getCookieValue(request, name) !== null,
	);
}

export function getOrCreateCsrfToken(request: Request): {
	token: string;
	cookieHeader?: string | undefined;
} {
	const existingCookie = getCookieValue(request, CSRF_COOKIE_NAME);
	if (existingCookie) {
		const token = parseCsrfCookie(existingCookie);
		if (token) {
			return { token };
		}
		// Cookie exists but is invalid/tampered - fall through to create new one
	}

	const token = createCsrfToken();
	const cookieValue = createCsrfCookieValue(token);
	const cookieHeader = serializeCookie(
		CSRF_COOKIE_NAME,
		cookieValue,
		CSRF_COOKIE_OPTIONS,
	);

	return { token, cookieHeader };
}

export function assertSameOrigin(request: Request): void {
	const origin = request.headers.get("origin");
	const referer = request.headers.get("referer");
	const requestOrigin = new URL(request.url).origin;

	const originMatches = origin === requestOrigin;
	let refererMatches = false;
	if (referer) {
		try {
			refererMatches = new URL(referer).origin === requestOrigin;
		} catch {
			refererMatches = false;
		}
	}

	if (!(originMatches || refererMatches)) {
		throw new CsrfValidationError({ origin, referer });
	}
}

export function assertCsrf(request: Request): void {
	if (!hasAuthSessionCookie(request)) {
		throw new CsrfValidationError({ reason: "missing_auth_cookie" });
	}

	assertSameOrigin(request);

	const headerToken = request.headers.get(CSRF_HEADER_NAME);
	const cookieValue = getCookieValue(request, CSRF_COOKIE_NAME);

	if (!(headerToken && cookieValue)) {
		throw new CsrfValidationError({ reason: "token_missing" });
	}

	// Parse and verify the cookie hash to detect tampering
	const cookieToken = parseCsrfCookie(cookieValue);
	if (!cookieToken) {
		throw new CsrfValidationError({ reason: "invalid_cookie" });
	}

	// Use timing-safe comparison to prevent timing attacks
	if (!safeCompare(headerToken, cookieToken)) {
		throw new CsrfValidationError({ reason: "token_mismatch" });
	}
}

/**
 * Read-only cookie store interface for Server Components.
 * Server Components can only read cookies, not set them.
 */
export interface ReadonlyCookieStore {
	get(name: string): { value: string } | undefined;
}

/**
 * Reads the CSRF token from cookies (read-only).
 * Use this in Server Components where cookies cannot be modified.
 * Returns undefined if no valid token exists - middleware should ensure
 * the cookie is set before the Server Component renders.
 *
 * @param cookieStore - The cookie store from Next.js cookies()
 * @returns The CSRF token or undefined if not present/invalid
 */
export function getCsrfTokenFromCookies(
	cookieStore: ReadonlyCookieStore,
): string | undefined {
	const existing = cookieStore.get(CSRF_COOKIE_NAME);
	if (existing) {
		return parseCsrfCookie(existing.value) ?? undefined;
	}
	return;
}
