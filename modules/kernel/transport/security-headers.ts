export interface SecurityHeadersPolicy {
	cspReportGroup: string;
	cspReportEndpoint: string;
	strictTransportSecurityMaxAgeSeconds: number;
	includeSubDomainsInHsts: boolean;
	preloadHsts: boolean;
}

interface SecurityHeader {
	key: string;
	value: string;
}

interface BuildSecurityHeadersParams {
	policy: SecurityHeadersPolicy;
	scriptNonce?: string;
	nodeEnv?: string | undefined;
	includeCsp?: boolean;
}

interface ResolveSecurityHeadersPolicyForNodeEnvParams {
	nodeEnv: string | undefined;
	basePolicy?: SecurityHeadersPolicy;
}

const PERMISSIONS_POLICY =
	"accelerometer=(), autoplay=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()";

export const defaultSecurityHeadersPolicy: SecurityHeadersPolicy = {
	cspReportGroup: "csp-endpoint",
	cspReportEndpoint: "/api/security/csp-report",
	strictTransportSecurityMaxAgeSeconds: 31_536_000,
	includeSubDomainsInHsts: true,
	preloadHsts: true,
};

export function resolveSecurityHeadersPolicyForNodeEnv(
	params: ResolveSecurityHeadersPolicyForNodeEnvParams,
): SecurityHeadersPolicy {
	const { nodeEnv, basePolicy = defaultSecurityHeadersPolicy } = params;
	if (nodeEnv !== "development") {
		return basePolicy;
	}

	return {
		...basePolicy,
		strictTransportSecurityMaxAgeSeconds: 0,
		includeSubDomainsInHsts: false,
		preloadHsts: false,
	};
}

function buildStrictTransportSecurityValue(
	policy: SecurityHeadersPolicy,
): string {
	const segments = [`max-age=${policy.strictTransportSecurityMaxAgeSeconds}`];
	if (policy.includeSubDomainsInHsts) {
		segments.push("includeSubDomains");
	}
	if (policy.preloadHsts) {
		segments.push("preload");
	}

	return segments.join("; ");
}

function buildContentSecurityPolicy(params: {
	policy: SecurityHeadersPolicy;
	scriptNonce: string | undefined;
	nodeEnv: string | undefined;
}): string {
	const { policy, scriptNonce, nodeEnv } = params;
	const isDevelopment = nodeEnv === "development";
	// 'unsafe-inline' is a CSP Level 1 fallback; CSP Level 2+ browsers
	// ignore it when a nonce is present, so the nonce is the effective policy.
	// 'strict-dynamic' is intentionally omitted: it causes browsers to ignore
	// 'self', which blocks same-origin framework bundles cached by cacheComponents.
	const scriptSources = ["'self'", "'unsafe-inline'"];
	if (scriptNonce) {
		scriptSources.push(`'nonce-${scriptNonce}'`);
	}
	if (isDevelopment) {
		scriptSources.push("'unsafe-eval'");
	}

	const styleSources = ["'self'", "'unsafe-inline'"];
	if (scriptNonce) {
		styleSources.push(`'nonce-${scriptNonce}'`);
	}
	styleSources.push("https://fonts.googleapis.com");

	return [
		"default-src 'self'",
		"base-uri 'none'",
		"font-src 'self' https://fonts.gstatic.com data:",
		"form-action 'self'",
		"frame-ancestors 'none'",
		"img-src 'self' https: data: blob:",
		"object-src 'none'",
		`script-src ${scriptSources.join(" ")}`,
		`style-src ${styleSources.join(" ")}`,
		"connect-src 'self' https:",
		`report-to ${policy.cspReportGroup}`,
		"upgrade-insecure-requests",
	].join("; ");
}

function buildReportToValue(policy: SecurityHeadersPolicy): string {
	return JSON.stringify({
		group: policy.cspReportGroup,
		max_age: 10_886_400,
		endpoints: [{ url: policy.cspReportEndpoint }],
	});
}

function buildReportingEndpointsValue(policy: SecurityHeadersPolicy): string {
	return `${policy.cspReportGroup}="${policy.cspReportEndpoint}"`;
}

export function buildSecurityHeaders(
	params: BuildSecurityHeadersParams,
): readonly SecurityHeader[] {
	const { policy, scriptNonce, nodeEnv, includeCsp = true } = params;
	const headers: SecurityHeader[] = [];

	if (includeCsp) {
		headers.push({
			key: "Content-Security-Policy",
			value: buildContentSecurityPolicy({
				policy,
				scriptNonce,
				nodeEnv,
			}),
		});
	}

	headers.push(
		{
			key: "Cross-Origin-Opener-Policy",
			value: "same-origin",
		},
		{
			key: "Report-To",
			value: buildReportToValue(policy),
		},
		{
			key: "Reporting-Endpoints",
			value: buildReportingEndpointsValue(policy),
		},
		{
			key: "X-Frame-Options",
			value: "DENY",
		},
		{
			key: "X-Content-Type-Options",
			value: "nosniff",
		},
		{
			key: "Strict-Transport-Security",
			value: buildStrictTransportSecurityValue(policy),
		},
		{
			key: "Permissions-Policy",
			value: PERMISSIONS_POLICY,
		},
		{
			key: "Referrer-Policy",
			value: "no-referrer",
		},
	);

	return headers;
}
