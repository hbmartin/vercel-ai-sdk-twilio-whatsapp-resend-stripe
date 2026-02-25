import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	loggerWarn: vi.fn(),
}));

vi.mock("@/modules/kernel/observability", () => ({
	createLogger: vi.fn(() => ({
		warn: mocks.loggerWarn,
		error: vi.fn(),
		info: vi.fn(),
		debug: vi.fn(),
	})),
}));

describe("POST /api/security/csp-report", () => {
	beforeEach(() => {
		vi.resetModules();
		vi.clearAllMocks();
	});

	it("accepts reporting api payloads with camelCase fields", async () => {
		const { POST } = await import("@/app/api/security/csp-report/route");
		const response = await POST(
			new Request("https://example.com/api/security/csp-report", {
				method: "POST",
				headers: {
					"content-type": "application/reports+json",
				},
				body: JSON.stringify([
					{
						type: "csp-violation",
						body: {
							documentURL: "https://example.com/app",
							blockedURL: "https://evil.example/script.js",
							effectiveDirective: "script-src-elem",
						},
					},
				]),
			}),
		);

		expect(response.status).toBe(204);
		expect(mocks.loggerWarn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "security.csp_report.received",
				details: expect.objectContaining({
					blockedUrl: "https://evil.example/script.js",
					documentUrl: "https://example.com/app",
					effectiveDirective: "script-src-elem",
				}),
			}),
		);
	});

	it("skips non-csp-violation report types", async () => {
		const { POST } = await import("@/app/api/security/csp-report/route");
		const response = await POST(
			new Request("https://example.com/api/security/csp-report", {
				method: "POST",
				headers: {
					"content-type": "application/reports+json",
				},
				body: JSON.stringify([
					{
						type: "deprecation",
						body: { id: "some-deprecation" },
					},
				]),
			}),
		);

		expect(response.status).toBe(204);
		expect(mocks.loggerWarn).not.toHaveBeenCalled();
	});

	it("returns 204 for invalid payloads", async () => {
		const { POST } = await import("@/app/api/security/csp-report/route");
		const response = await POST(
			new Request("https://example.com/api/security/csp-report", {
				method: "POST",
				body: "not-json",
			}),
		);

		expect(response.status).toBe(204);
		expect(mocks.loggerWarn).not.toHaveBeenCalled();
	});
});
