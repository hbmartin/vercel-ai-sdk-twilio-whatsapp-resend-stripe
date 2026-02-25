import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	withSentryConfig: vi.fn((config) => config),
	withWorkflow: vi.fn((config) => config),
}));

vi.mock("@sentry/nextjs", () => ({
	withSentryConfig: mocks.withSentryConfig,
}));

vi.mock("workflow/next", () => ({
	withWorkflow: mocks.withWorkflow,
}));

function findHeader(
	headers: ReadonlyArray<{ key: string; value: string }>,
	key: string,
): string | undefined {
	return headers.find((header) => header.key === key)?.value;
}

describe("next.config security headers", () => {
	beforeEach(() => {
		vi.resetModules();
		vi.clearAllMocks();
		vi.spyOn(console, "log").mockImplementation(() => {});
	});

	afterEach(() => {
		vi.unstubAllEnvs();
		vi.restoreAllMocks();
	});

	it("applies global security headers with strict HSTS outside development", async () => {
		vi.stubEnv("NODE_ENV", "test");
		const { default: config } = await import("../next.config");
		const headerRules = await config.headers?.();
		const globalRule = headerRules?.find((rule) => rule.source === "/:path*");
		const avatarPattern = config.images?.remotePatterns?.find(
			(pattern) => pattern.hostname === "avatar.vercel.sh",
		);

		expect(globalRule).toBeDefined();
		expect(avatarPattern?.protocol).toBe("https");
		if (!globalRule) {
			return;
		}

		expect(findHeader(globalRule.headers, "X-Frame-Options")).toBe("DENY");
		expect(findHeader(globalRule.headers, "X-Content-Type-Options")).toBe(
			"nosniff",
		);
		expect(findHeader(globalRule.headers, "Strict-Transport-Security")).toBe(
			"max-age=31536000; includeSubDomains; preload",
		);
		expect(findHeader(globalRule.headers, "Permissions-Policy")).toContain(
			"camera=()",
		);
		expect(findHeader(globalRule.headers, "Referrer-Policy")).toBe(
			"no-referrer",
		);
		expect(findHeader(globalRule.headers, "Cross-Origin-Opener-Policy")).toBe(
			"same-origin",
		);
		expect(findHeader(globalRule.headers, "Report-To")).toContain(
			"csp-endpoint",
		);
		expect(findHeader(globalRule.headers, "Reporting-Endpoints")).toContain(
			'csp-endpoint="/api/security/csp-report"',
		);

		expect(
			findHeader(globalRule.headers, "Content-Security-Policy"),
		).toBeUndefined();
	});

	it("sets non-persistent HSTS in development", async () => {
		vi.stubEnv("NODE_ENV", "development");
		const { default: config } = await import("../next.config");
		const headerRules = await config.headers?.();
		const globalRule = headerRules?.find((rule) => rule.source === "/:path*");

		expect(globalRule).toBeDefined();
		if (!globalRule) {
			return;
		}

		expect(findHeader(globalRule.headers, "Strict-Transport-Security")).toBe(
			"max-age=0",
		);
	});
});
