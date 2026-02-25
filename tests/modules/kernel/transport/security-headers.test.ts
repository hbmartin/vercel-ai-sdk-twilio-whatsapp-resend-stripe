import { describe, expect, it } from "vitest";
import {
	buildSecurityHeaders,
	defaultSecurityHeadersPolicy,
	resolveSecurityHeadersPolicyForNodeEnv,
	type SecurityHeadersPolicy,
} from "@/modules/kernel/transport/security-headers";

function findHeaderValue(
	headers: ReadonlyArray<{ key: string; value: string }>,
	key: string,
): string | undefined {
	return headers.find((header) => header.key === key)?.value;
}

describe("security headers", () => {
	describe("resolveSecurityHeadersPolicyForNodeEnv", () => {
		it("returns the base policy outside development", () => {
			const basePolicy: SecurityHeadersPolicy = {
				cspReportGroup: "custom-group",
				cspReportEndpoint: "/api/security/custom-report",
				strictTransportSecurityMaxAgeSeconds: 86_400,
				includeSubDomainsInHsts: true,
				preloadHsts: false,
			};

			const policy = resolveSecurityHeadersPolicyForNodeEnv({
				nodeEnv: "production",
				basePolicy,
			});

			expect(policy).toEqual(basePolicy);
		});

		it("disables HSTS preloading flags in development", () => {
			const policy = resolveSecurityHeadersPolicyForNodeEnv({
				nodeEnv: "development",
				basePolicy: defaultSecurityHeadersPolicy,
			});

			expect(policy).toMatchObject({
				cspReportGroup: defaultSecurityHeadersPolicy.cspReportGroup,
				cspReportEndpoint: defaultSecurityHeadersPolicy.cspReportEndpoint,
				strictTransportSecurityMaxAgeSeconds: 0,
				includeSubDomainsInHsts: false,
				preloadHsts: false,
			});
		});
	});

	describe("buildSecurityHeaders", () => {
		it("builds CSP with nonce and unsafe-inline fallback", () => {
			const nonce = "test-nonce";
			const headers = buildSecurityHeaders({
				policy: defaultSecurityHeadersPolicy,
				scriptNonce: nonce,
			});
			const csp = findHeaderValue(headers, "Content-Security-Policy");

			expect(csp).toContain(
				`script-src 'self' 'unsafe-inline' 'nonce-${nonce}'`,
			);
			expect(csp).toContain(
				`style-src 'self' 'unsafe-inline' 'nonce-${nonce}' https://fonts.googleapis.com`,
			);
			expect(csp).toContain("font-src 'self' https://fonts.gstatic.com data:");
			expect(csp).not.toContain("'strict-dynamic'");
			expect(csp).not.toContain("report-uri");
			expect(csp).toContain("report-to csp-endpoint");
		});

		it("omits nonce directives when no nonce is provided", () => {
			const headers = buildSecurityHeaders({
				policy: defaultSecurityHeadersPolicy,
			});
			const csp = findHeaderValue(headers, "Content-Security-Policy");

			expect(csp).toContain("script-src 'self' 'unsafe-inline'");
			expect(csp).not.toContain("'nonce-");
		});

		it("adds unsafe-eval in development alongside nonce", () => {
			const nonce = "dev-nonce";
			const headers = buildSecurityHeaders({
				policy: defaultSecurityHeadersPolicy,
				scriptNonce: nonce,
				nodeEnv: "development",
			});
			const csp = findHeaderValue(headers, "Content-Security-Policy");

			expect(csp).toContain(
				`script-src 'self' 'unsafe-inline' 'nonce-${nonce}' 'unsafe-eval'`,
			);
			expect(csp).toContain(
				`style-src 'self' 'unsafe-inline' 'nonce-${nonce}' https://fonts.googleapis.com`,
			);
		});

		it("omits unsafe-eval in production", () => {
			const headers = buildSecurityHeaders({
				policy: defaultSecurityHeadersPolicy,
				scriptNonce: "prod-nonce",
				nodeEnv: "production",
			});
			const csp = findHeaderValue(headers, "Content-Security-Policy");

			expect(csp).not.toContain("'unsafe-eval'");
		});

		it("omits CSP when includeCsp is false", () => {
			const headers = buildSecurityHeaders({
				policy: defaultSecurityHeadersPolicy,
				includeCsp: false,
			});

			expect(
				findHeaderValue(headers, "Content-Security-Policy"),
			).toBeUndefined();
		});

		it("builds strict transport security from policy flags", () => {
			const headers = buildSecurityHeaders({
				policy: {
					...defaultSecurityHeadersPolicy,
					strictTransportSecurityMaxAgeSeconds: 123,
					includeSubDomainsInHsts: false,
					preloadHsts: false,
				},
			});
			const strictTransport = findHeaderValue(
				headers,
				"Strict-Transport-Security",
			);

			expect(strictTransport).toBe("max-age=123");
		});
	});
});
