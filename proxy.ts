import { type NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import {
	ADMIN_LAST_PAGE_COOKIE,
	isValidAdminPath,
} from "@/components/admin/admin-paths";
import { getAuthSecret } from "@/modules/kernel/config/auth";
import {
	isDevelopmentEnvironment,
	isProductionEnvironment,
} from "@/modules/kernel/config/environment";
// Import directly from edge-compatible module to avoid node:async_hooks dependency
import { generateRequestId } from "@/modules/kernel/observability/request-id";
import { getOrCreateCsrfToken } from "@/modules/kernel/transport/csrf";
import {
	buildSecurityHeaders,
	defaultSecurityHeadersPolicy,
	type SecurityHeadersPolicy,
} from "@/modules/kernel/transport/security-headers";

const AUTH_EXEMPT_PREFIXES = [
	"/api/auth",
	"/api/webhooks",
	"/api/whatsapp",
	"/api/twilio",
	"/api/security",
	"/.well-known/workflow",
] as const;

// Routes accessible without authentication that redirect authenticated users away
const LOGIN_ONLY_PREFIXES = ["/login", "/welcome"] as const;

// Routes accessible by both authenticated and unauthenticated users
const PUBLIC_PREFIXES = ["/invite/", "/totp/enroll/"] as const;

const PUBLIC_FILE_EXTENSION_REGEX =
	/\.(?:ico|jpe?g|png|svg|gif|webp|js|mjs|cjs|css|map|txt|xml|webmanifest|woff2?|ttf|otf|eot)$/i;
const REQUEST_ID_HEADER = "x-request-id";
const NONCE_HEADER = "x-nonce";
const CONTENT_SECURITY_POLICY_HEADER = "Content-Security-Policy";
const ROUTER_PREFETCH_HEADER = "next-router-prefetch";
const PURPOSE_HEADER = "purpose";
const X_FORWARDED_PROTO_HEADER = "x-forwarded-proto";
const FORWARDED_HEADER = "forwarded";

interface ResponseSecurityContext {
	requestId: string;
	scriptNonce: string;
	responseSecurityHeaders: readonly { key: string; value: string }[];
	contentSecurityPolicy: string | undefined;
}

function createScriptNonce(): string {
	return Buffer.from(crypto.randomUUID()).toString("base64");
}

function resolveResponseSecurityContext(
	request: NextRequest,
): ResponseSecurityContext {
	const scriptNonce = createScriptNonce();
	const policy = getRequestSecurityHeadersPolicy(request);
	const responseSecurityHeaders = buildSecurityHeaders({
		policy,
		scriptNonce,
		nodeEnv: isDevelopmentEnvironment ? "development" : "production",
	});
	const contentSecurityPolicy = responseSecurityHeaders.find(
		(header) => header.key === CONTENT_SECURITY_POLICY_HEADER,
	)?.value;

	return {
		requestId: resolveRequestId(request),
		scriptNonce,
		responseSecurityHeaders,
		contentSecurityPolicy,
	};
}

function resolveRequestId(request: NextRequest): string {
	return (
		request.headers.get(REQUEST_ID_HEADER) ??
		request.headers.get("x-vercel-id") ??
		generateRequestId()
	);
}

function getRequestSecurityHeadersPolicy(
	request: NextRequest,
): SecurityHeadersPolicy {
	return {
		...defaultSecurityHeadersPolicy,
		cspReportEndpoint: new URL(
			defaultSecurityHeadersPolicy.cspReportEndpoint,
			request.nextUrl.origin,
		).toString(),
	};
}

function applyResponseSecurityHeaders(
	response: NextResponse,
	headers: readonly { key: string; value: string }[],
): void {
	for (const header of headers) {
		response.headers.set(header.key, header.value);
	}
}

function finalizeResponse(params: {
	response: NextResponse;
	securityContext: ResponseSecurityContext;
}): NextResponse {
	params.response.headers.set(
		REQUEST_ID_HEADER,
		params.securityContext.requestId,
	);
	params.response.headers.set(NONCE_HEADER, params.securityContext.scriptNonce);
	applyResponseSecurityHeaders(
		params.response,
		params.securityContext.responseSecurityHeaders,
	);
	return params.response;
}

function redirectWithRequestHeaders(
	request: NextRequest,
	url: string | URL,
): NextResponse {
	const securityContext = resolveResponseSecurityContext(request);
	return finalizeResponse({
		response: NextResponse.redirect(url),
		securityContext,
	});
}

function matchesPrefix(pathname: string, prefixes: readonly string[]): boolean {
	return prefixes.some((prefix) => {
		if (prefix.endsWith("/")) {
			return pathname.startsWith(prefix);
		}
		return pathname === prefix || pathname.startsWith(`${prefix}/`);
	});
}

function isPublicStaticAsset(pathname: string, isApiRoute: boolean): boolean {
	return PUBLIC_FILE_EXTENSION_REGEX.test(pathname) && !isApiRoute;
}

function isPrefetchRequest(request: NextRequest): boolean {
	if (request.headers.has(ROUTER_PREFETCH_HEADER)) {
		return true;
	}

	return request.headers.get(PURPOSE_HEADER) === "prefetch";
}

function buildLoginRedirectUrl(request: NextRequest): URL {
	const loginUrl = new URL("/login", request.url);
	const requestedPath = `${request.nextUrl.pathname}${request.nextUrl.search}`;

	if (requestedPath && requestedPath !== "/login") {
		loginUrl.searchParams.set("redirectUrl", requestedPath);
	}

	return loginUrl;
}

function getForwardedProtocol(request: NextRequest): string | undefined {
	const forwardedProtocolValue = request.headers.get(X_FORWARDED_PROTO_HEADER);
	if (forwardedProtocolValue) {
		const protocol = forwardedProtocolValue.split(",")[0]?.trim();
		return protocol ? protocol.toLowerCase() : undefined;
	}

	const forwardedHeaderValue = request.headers.get(FORWARDED_HEADER);
	if (!forwardedHeaderValue) {
		return undefined;
	}

	const firstForwardedEntry = forwardedHeaderValue.split(",")[0];
	if (!firstForwardedEntry) {
		return undefined;
	}

	for (const part of firstForwardedEntry.split(";")) {
		const trimmedPart = part.trim();
		if (!trimmedPart.toLowerCase().startsWith("proto=")) {
			continue;
		}

		const protocol = trimmedPart.slice("proto=".length).replaceAll('"', "");
		return protocol ? protocol.toLowerCase() : undefined;
	}

	return undefined;
}

function isHttpsRequest(request: NextRequest): boolean {
	const forwardedProtocol = getForwardedProtocol(request);
	if (forwardedProtocol) {
		return forwardedProtocol === "https";
	}

	return request.nextUrl.protocol === "https:";
}

function createHttpsRedirectUrl(request: NextRequest): URL {
	const redirectUrl = request.nextUrl.clone();
	redirectUrl.protocol = "https:";
	return redirectUrl;
}

// Control characters that could enable injection attacks (NUL, CRLF, etc.)
// biome-ignore lint/suspicious/noControlCharactersInRegex: intentional security check for control char injection
const CONTROL_CHAR_REGEX = /[\x00-\x1f\x7f]/;

function hasUnsafePathCharacters(path: string): boolean {
	return (
		CONTROL_CHAR_REGEX.test(path) ||
		path.includes("\\") ||
		!path.startsWith("/") ||
		path.startsWith("//")
	);
}

function changesUrlOrigin(path: string, testOrigin: string): boolean {
	try {
		const parsed = new URL(path, testOrigin);
		return parsed.origin !== testOrigin;
	} catch {
		return true; // Parse failure = unsafe
	}
}

function isSafeRedirectPath(path: string): boolean {
	// Validate raw path first (already decoded once by searchParams.get)
	if (hasUnsafePathCharacters(path)) {
		return false;
	}

	// URL origin check on raw path
	const testOrigin = "https://test.invalid";
	if (changesUrlOrigin(path, testOrigin)) {
		return false;
	}

	// Defense in depth: try to decode and validate decoded path too
	// This catches encoded attacks like /%2Fevil.com -> //evil.com
	// If decode fails (path contains literal % not followed by valid hex), that's OK
	try {
		const decoded = decodeURIComponent(path);
		if (decoded !== path) {
			if (hasUnsafePathCharacters(decoded)) {
				return false;
			}
			// Also check decoded path doesn't change origin
			if (changesUrlOrigin(decoded, testOrigin)) {
				return false;
			}
		}
	} catch {
		// Decode failed - path contains literal % (e.g., /search?q=100%)
		// Raw path was already validated above, so this is fine
	}

	return true;
}

function getAuthenticatedRedirectTarget(request: NextRequest): string {
	const redirectParam = request.nextUrl.searchParams.get("redirectUrl");
	if (!(redirectParam && isSafeRedirectPath(redirectParam))) {
		return "/";
	}
	// Return validated path directly - isSafeRedirectPath ensures it's safe
	return redirectParam;
}

/**
 * Handle admin route response with CSRF cookie if needed.
 * Only sets CSRF cookie for authenticated users as a defense-in-depth measure.
 * Redirects /admin to last visited admin page when cookie is present.
 */
function handleAdminRoute(
	request: NextRequest,
	isAuthenticated: boolean,
): NextResponse {
	if (!isAuthenticated) {
		return nextWithRequestId(request);
	}

	if (request.nextUrl.pathname === "/admin") {
		const lastPage = request.cookies.get(ADMIN_LAST_PAGE_COOKIE)?.value;
		if (lastPage && isValidAdminPath(lastPage)) {
			return redirectWithRequestHeaders(
				request,
				new URL(lastPage, request.url),
			);
		}
	}

	const response = nextWithRequestId(request);
	const { cookieHeader } = getOrCreateCsrfToken(request);
	if (cookieHeader) {
		response.headers.append("Set-Cookie", cookieHeader);
	}
	return response;
}

/**
 * Create a NextResponse with request ID injected.
 */
function nextWithRequestId(request: NextRequest): NextResponse {
	const securityContext = resolveResponseSecurityContext(request);

	const requestHeaders = new Headers(request.headers);
	requestHeaders.set(REQUEST_ID_HEADER, securityContext.requestId);
	requestHeaders.set(NONCE_HEADER, securityContext.scriptNonce);
	requestHeaders.set("x-pathname", request.nextUrl.pathname);
	if (securityContext.contentSecurityPolicy) {
		requestHeaders.set(
			CONTENT_SECURITY_POLICY_HEADER,
			securityContext.contentSecurityPolicy,
		);
	}

	return finalizeResponse({
		response: NextResponse.next({
			request: { headers: requestHeaders },
		}),
		securityContext,
	});
}

function skipAuthentication(
	request: NextRequest,
	pathname: string,
	isApiRoute: boolean,
): boolean {
	return (
		isPrefetchRequest(request) ||
		isPublicStaticAsset(pathname, isApiRoute) ||
		matchesPrefix(pathname, AUTH_EXEMPT_PREFIXES)
	);
}

export async function proxy(request: NextRequest) {
	if (isProductionEnvironment && !isHttpsRequest(request)) {
		return redirectWithRequestHeaders(request, createHttpsRedirectUrl(request));
	}

	const { pathname } = request.nextUrl;
	const isApiRoute = pathname.startsWith("/api");

	if (skipAuthentication(request, pathname, isApiRoute)) {
		return nextWithRequestId(request);
	}

	const authSecret = getAuthSecret();
	const token = await getToken({
		req: request,
		secureCookie: !isDevelopmentEnvironment,
		...(authSecret ? { secret: authSecret } : {}),
	});

	const isLoginOnlyRoute = matchesPrefix(pathname, LOGIN_ONLY_PREFIXES);
	const isPublicRoute = matchesPrefix(pathname, PUBLIC_PREFIXES);

	if (!token) {
		if (isLoginOnlyRoute || isPublicRoute) {
			return nextWithRequestId(request);
		}
		return redirectWithRequestHeaders(request, buildLoginRedirectUrl(request));
	}

	if (isLoginOnlyRoute) {
		const redirectTarget = getAuthenticatedRedirectTarget(request);
		// Use string concatenation to preserve literal percent characters
		return redirectWithRequestHeaders(
			request,
			`${request.nextUrl.origin}${redirectTarget}`,
		);
	}

	if (isPublicRoute) {
		return nextWithRequestId(request);
	}

	if (pathname.startsWith("/admin")) {
		return handleAdminRoute(request, true);
	}

	return nextWithRequestId(request);
}

export const config = {
	matcher: [
		{
			/*
			 * Match all request paths except for the ones starting with:
			 * - _next/static (static files)
			 * - _next/image (image optimization files)
			 * - favicon.ico, sitemap.xml, robots.txt (metadata files)
			 */
			source:
				"/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)",
			missing: [
				{ type: "header", key: "x-nonce" },
				{ type: "header", key: "next-router-prefetch" },
				{ type: "header", key: "purpose", value: "prefetch" },
			],
		},
	],
};
