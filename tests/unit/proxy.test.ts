import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { proxy } from "@/proxy";

const mocks = vi.hoisted(() => ({
	getToken: vi.fn(),
	getAuthSecret: vi.fn(),
	isDevelopmentEnvironment: false as boolean,
	isProductionEnvironment: false as boolean,
	generateRequestId: vi.fn(),
	getOrCreateCsrfToken: vi.fn(),
}));

vi.mock("next-auth/jwt", () => ({
	getToken: mocks.getToken,
}));

vi.mock("@/modules/kernel/config/auth", () => ({
	getAuthSecret: mocks.getAuthSecret,
}));

vi.mock("@/modules/kernel/config/environment", () => ({
	get isDevelopmentEnvironment() {
		return mocks.isDevelopmentEnvironment;
	},
	get isProductionEnvironment() {
		return mocks.isProductionEnvironment;
	},
}));

vi.mock("@/modules/kernel/observability/request-id", () => ({
	generateRequestId: mocks.generateRequestId,
}));

vi.mock("@/modules/kernel/transport/csrf", () => ({
	getOrCreateCsrfToken: mocks.getOrCreateCsrfToken,
}));

beforeEach(() => {
	mocks.getToken.mockReset();
	mocks.getAuthSecret.mockReset();
	mocks.generateRequestId.mockReset();
	mocks.getOrCreateCsrfToken.mockReset();

	mocks.getAuthSecret.mockReturnValue(undefined);
	mocks.isDevelopmentEnvironment = false;
	mocks.isProductionEnvironment = false;
	mocks.generateRequestId.mockReturnValue("req-123");
	mocks.getOrCreateCsrfToken.mockReturnValue({ cookieHeader: undefined });
});

describe("proxy middleware", () => {
	describe("https enforcement", () => {
		it("redirects plaintext traffic to https in production", async () => {
			mocks.isProductionEnvironment = true;
			const request = new NextRequest("http://example.com/login?tab=1", {
				headers: { "x-forwarded-proto": "http" },
			});

			const response = await proxy(request);

			expect(response.status).toBe(307);
			expect(response.headers.get("location")).toBe(
				"https://example.com/login?tab=1",
			);
			expect(mocks.getToken).not.toHaveBeenCalled();
		});

		it("allows requests already forwarded as https in production", async () => {
			mocks.isProductionEnvironment = true;
			mocks.getToken.mockResolvedValueOnce(null);
			const request = new NextRequest("http://example.com/login", {
				headers: { "x-forwarded-proto": "https" },
			});

			const response = await proxy(request);

			expect(response.status).toBe(200);
			expect(response.headers.get("location")).toBeNull();
		});
	});

	describe("public static assets", () => {
		it.each([
			"/favicon.ico",
			"/logo.png",
			"/image.jpg",
			"/image.jpeg",
			"/icon.svg",
			"/photo.gif",
			"/banner.webp",
			"/theme-color.js",
		])("allows %s without authentication", async (path) => {
			const request = new NextRequest(`http://localhost${path}`);

			const response = await proxy(request);

			expect(mocks.getToken).not.toHaveBeenCalled();
			expect(response.status).toBe(200);
			expect(response.headers.get("x-request-id")).toBe("req-123");
		});

		it("does not treat API routes with image extensions as static assets", async () => {
			mocks.getToken.mockResolvedValueOnce(null);
			const request = new NextRequest("http://localhost/api/image.png");

			const response = await proxy(request);

			expect(mocks.getToken).toHaveBeenCalledOnce();
			expect(response.status).toBe(307);
		});

		it("skips auth checks for router prefetch requests", async () => {
			const request = new NextRequest("http://localhost/dashboard", {
				headers: { "next-router-prefetch": "1" },
			});

			const response = await proxy(request);

			expect(mocks.getToken).not.toHaveBeenCalled();
			expect(response.status).toBe(200);
		});
	});

	describe("exempt API routes", () => {
		it.each([
			"/api/auth/signin",
			"/api/auth/callback",
			"/api/webhooks/stripe",
			"/api/webhooks/other",
			"/api/whatsapp/webhook",
		])("allows %s without authentication", async (path) => {
			const request = new NextRequest(`http://localhost${path}`);

			const response = await proxy(request);

			expect(mocks.getToken).not.toHaveBeenCalled();
			expect(response.status).toBe(200);
			expect(response.headers.get("x-request-id")).toBe("req-123");
		});

		it("requires authentication for /api/sentry-test", async () => {
			mocks.getToken.mockResolvedValueOnce(null);
			const request = new NextRequest("http://localhost/api/sentry-test");

			const response = await proxy(request);

			expect(mocks.getToken).toHaveBeenCalledOnce();
			expect(response.status).toBe(307);
		});
	});

	describe("public routes for unauthenticated users", () => {
		it("allows /login without authentication", async () => {
			mocks.getToken.mockResolvedValueOnce(null);
			const request = new NextRequest("http://localhost/login");

			const response = await proxy(request);

			expect(response.status).toBe(200);
			expect(response.headers.get("location")).toBeNull();
		});

		it("allows /invite/* without authentication", async () => {
			mocks.getToken.mockResolvedValueOnce(null);
			const request = new NextRequest("http://localhost/invite/abc123");

			const response = await proxy(request);

			expect(response.status).toBe(200);
			expect(response.headers.get("location")).toBeNull();
		});

		it("allows /welcome without authentication", async () => {
			mocks.getToken.mockResolvedValueOnce(null);
			const request = new NextRequest("http://localhost/welcome");

			const response = await proxy(request);

			expect(response.status).toBe(200);
			expect(response.headers.get("location")).toBeNull();
		});

		it("allows /welcome/step2 without authentication", async () => {
			mocks.getToken.mockResolvedValueOnce(null);
			const request = new NextRequest("http://localhost/welcome/step2");

			const response = await proxy(request);

			expect(response.status).toBe(200);
			expect(response.headers.get("location")).toBeNull();
		});
	});

	describe("authenticated user accessing public routes", () => {
		it("redirects from /login to / when authenticated", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			const request = new NextRequest("http://localhost/login");

			const response = await proxy(request);

			expect(response.status).toBe(307);
			expect(response.headers.get("location")).toBe("http://localhost/");
		});

		it("redirects to redirectUrl when authenticated at /login", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			const request = new NextRequest(
				"http://localhost/login?redirectUrl=/dashboard",
			);

			const response = await proxy(request);

			expect(response.status).toBe(307);
			expect(response.headers.get("location")).toBe(
				"http://localhost/dashboard",
			);
		});

		it("ignores external redirectUrl (no leading slash)", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			const request = new NextRequest(
				"http://localhost/login?redirectUrl=https://evil.com",
			);

			const response = await proxy(request);

			expect(response.status).toBe(307);
			expect(response.headers.get("location")).toBe("http://localhost/");
		});

		it("blocks URL-encoded protocol-relative redirect (//evil.com)", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			// %2F = / so /%2Fevil.com decodes to //evil.com
			const request = new NextRequest(
				"http://localhost/login?redirectUrl=/%2Fevil.com",
			);

			const response = await proxy(request);

			expect(response.status).toBe(307);
			expect(response.headers.get("location")).toBe("http://localhost/");
		});

		it("blocks URL-encoded backslash redirect (/\\evil.com)", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			// %5C = \ so /%5Cevil.com decodes to /\evil.com
			const request = new NextRequest(
				"http://localhost/login?redirectUrl=/%5Cevil.com",
			);

			const response = await proxy(request);

			expect(response.status).toBe(307);
			expect(response.headers.get("location")).toBe("http://localhost/");
		});

		it("allows paths with invalid percent sequences (not an attack)", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			// %ZZ is invalid percent encoding, but it's a valid path on our origin
			const request = new NextRequest(
				"http://localhost/login?redirectUrl=/%ZZevil",
			);

			const response = await proxy(request);

			expect(response.status).toBe(307);
			// Path is valid - just an odd but safe destination on our origin
			expect(response.headers.get("location")).toBe("http://localhost/%ZZevil");
		});

		it("allows valid URL-encoded paths", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			// %20 = space, should decode to /dashboard page and remain valid
			const request = new NextRequest(
				"http://localhost/login?redirectUrl=/dashboard%20page",
			);

			const response = await proxy(request);

			expect(response.status).toBe(307);
			expect(response.headers.get("location")).toBe(
				"http://localhost/dashboard%20page",
			);
		});

		it("blocks CRLF injection attempt", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			// %0d%0a = CRLF, could enable header injection
			const request = new NextRequest(
				"http://localhost/login?redirectUrl=/foo%0d%0aSet-Cookie:evil",
			);

			const response = await proxy(request);

			expect(response.status).toBe(307);
			expect(response.headers.get("location")).toBe("http://localhost/");
		});

		it("blocks NUL byte injection", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			// %00 = NUL byte
			const request = new NextRequest(
				"http://localhost/login?redirectUrl=/foo%00bar",
			);

			const response = await proxy(request);

			expect(response.status).toBe(307);
			expect(response.headers.get("location")).toBe("http://localhost/");
		});

		it("blocks backslash in middle of path", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			// Backslash later in path could be normalized by browsers
			const request = new NextRequest(
				"http://localhost/login?redirectUrl=/foo%5Cbar",
			);

			const response = await proxy(request);

			expect(response.status).toBe(307);
			expect(response.headers.get("location")).toBe("http://localhost/");
		});

		it("blocks literal backslash in path", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			const request = new NextRequest(
				"http://localhost/login?redirectUrl=/foo\\bar",
			);

			const response = await proxy(request);

			expect(response.status).toBe(307);
			expect(response.headers.get("location")).toBe("http://localhost/");
		});

		it("extracts only pathname from redirect to prevent origin manipulation", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			// Valid path with query string should preserve path+search
			const request = new NextRequest(
				"http://localhost/login?redirectUrl=/dashboard?tab=settings",
			);

			const response = await proxy(request);

			expect(response.status).toBe(307);
			// Should extract pathname+search, not pass raw string
			expect(response.headers.get("location")).toBe(
				"http://localhost/dashboard?tab=settings",
			);
		});

		it("allows paths containing literal percent signs", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			// %25 encodes to %, so after searchParams.get we have /search?q=100%
			// This should NOT throw or reject - it's a valid destination
			const request = new NextRequest(
				"http://localhost/login?redirectUrl=/search?q=100%25",
			);

			const response = await proxy(request);

			expect(response.status).toBe(307);
			// searchParams.get decodes %25 to %, URL preserves it
			expect(response.headers.get("location")).toBe(
				"http://localhost/search?q=100%",
			);
		});

		it("allows paths with incomplete percent encoding that are already decoded", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			// After searchParams decoding, we might have paths with % followed by non-hex
			// This is valid as a literal character in the decoded string
			const request = new NextRequest(
				"http://localhost/login?redirectUrl=/discount%2550off",
			);

			const response = await proxy(request);

			expect(response.status).toBe(307);
			// %25 -> %, so path becomes /discount%50off (literal %50)
			expect(response.headers.get("location")).toBe(
				"http://localhost/discount%50off",
			);
		});
	});

	describe("admin routes", () => {
		it("allows authenticated users to access /admin without last-page cookie", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			const request = new NextRequest("http://localhost/admin");

			const response = await proxy(request);

			expect(response.status).toBe(200);
			expect(response.headers.get("x-request-id")).toBe("req-123");
		});

		it("redirects /admin to last-page cookie value when valid", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			const request = new NextRequest("http://localhost/admin", {
				headers: { cookie: "__Host-admin-last-page=/admin/messages" },
			});

			const response = await proxy(request);

			expect(response.status).toBe(307);
			expect(response.headers.get("location")).toBe(
				"http://localhost/admin/messages",
			);
		});

		it("redirects /admin to last-page sub-path", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			const request = new NextRequest("http://localhost/admin", {
				headers: {
					cookie: "__Host-admin-last-page=/admin/messages/chat-123",
				},
			});

			const response = await proxy(request);

			expect(response.status).toBe(307);
			expect(response.headers.get("location")).toBe(
				"http://localhost/admin/messages/chat-123",
			);
		});

		it("ignores invalid last-page cookie value", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			const request = new NextRequest("http://localhost/admin", {
				headers: { cookie: "__Host-admin-last-page=/admin/unknown" },
			});

			const response = await proxy(request);

			expect(response.status).toBe(200);
			expect(response.headers.get("location")).toBeNull();
		});

		it("ignores last-page cookie with path traversal", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			const request = new NextRequest("http://localhost/admin", {
				headers: { cookie: "__Host-admin-last-page=//evil.com" },
			});

			const response = await proxy(request);

			expect(response.status).toBe(200);
			expect(response.headers.get("location")).toBeNull();
		});

		it("does not redirect admin sub-pages based on last-page cookie", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			const request = new NextRequest("http://localhost/admin/invites", {
				headers: { cookie: "__Host-admin-last-page=/admin/messages" },
			});

			const response = await proxy(request);

			expect(response.status).toBe(200);
			expect(response.headers.get("location")).toBeNull();
		});

		it("sets CSRF cookie for authenticated admin access", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			mocks.getOrCreateCsrfToken.mockReturnValueOnce({
				cookieHeader: "csrf-token=abc123; Path=/; HttpOnly",
			});
			const request = new NextRequest("http://localhost/admin/settings");

			const response = await proxy(request);

			expect(response.status).toBe(200);
			expect(response.headers.get("set-cookie")).toBe(
				"csrf-token=abc123; Path=/; HttpOnly",
			);
		});

		it("redirects unauthenticated admin access to login", async () => {
			mocks.getToken.mockResolvedValueOnce(null);
			const request = new NextRequest("http://localhost/admin");

			const response = await proxy(request);

			expect(response.status).toBe(307);
			expect(response.headers.get("location")).toContain(
				"/login?redirectUrl=%2Fadmin",
			);
		});
	});

	describe("protected routes", () => {
		it("allows authenticated users to access protected routes", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			const request = new NextRequest("http://localhost/dashboard");

			const response = await proxy(request);

			expect(response.status).toBe(200);
			expect(response.headers.get("x-request-id")).toBe("req-123");
		});

		it("redirects unauthenticated users to login with redirectUrl", async () => {
			mocks.getToken.mockResolvedValueOnce(null);
			const request = new NextRequest(
				"http://localhost/dashboard?tab=settings",
			);

			const response = await proxy(request);

			expect(response.status).toBe(307);
			expect(response.headers.get("location")).toContain(
				"/login?redirectUrl=%2Fdashboard%3Ftab%3Dsettings",
			);
		});

		it("allows Stripe webhooks without authentication", async () => {
			const request = new NextRequest("http://localhost/api/webhooks/stripe");

			const response = await proxy(request);

			expect(mocks.getToken).not.toHaveBeenCalled();
			expect(response.status).toBe(200);
			expect(response.headers.get("location")).toBeNull();
			expect(response.headers.get("x-request-id")).toBe("req-123");
		});

		it("redirects unauthenticated API requests to login", async () => {
			mocks.getToken.mockResolvedValueOnce(null);
			const request = new NextRequest("http://localhost/api/secure");

			const response = await proxy(request);

			expect(mocks.getToken).toHaveBeenCalledOnce();
			expect(response.status).toBe(307);
			expect(response.headers.get("location")).toContain(
				"/login?redirectUrl=%2Fapi%2Fsecure",
			);
		});
	});

	describe("request ID propagation", () => {
		it("uses existing x-request-id header for protected routes", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			const request = new NextRequest("http://localhost/dashboard", {
				headers: { "x-request-id": "existing-request-id" },
			});

			const response = await proxy(request);

			expect(response.headers.get("x-request-id")).toBe("existing-request-id");
			expect(mocks.generateRequestId).not.toHaveBeenCalled();
		});

		it("uses x-vercel-id as fallback for request ID on protected routes", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			const request = new NextRequest("http://localhost/dashboard", {
				headers: { "x-vercel-id": "vercel-generated-id" },
			});

			const response = await proxy(request);

			expect(response.headers.get("x-request-id")).toBe("vercel-generated-id");
			expect(mocks.generateRequestId).not.toHaveBeenCalled();
		});

		it("generates request ID when no existing ID headers present", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			const request = new NextRequest("http://localhost/dashboard");

			const response = await proxy(request);

			expect(response.headers.get("x-request-id")).toBe("req-123");
			expect(mocks.generateRequestId).toHaveBeenCalledOnce();
		});
	});

	describe("CSP nonce propagation", () => {
		it("binds nonce in CSP with unsafe-inline fallback", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			const request = new NextRequest("http://localhost/dashboard");

			const response = await proxy(request);
			const responseNonce = response.headers.get("x-nonce");
			const csp = response.headers.get("content-security-policy");

			expect(responseNonce).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);
			expect(csp).toContain(
				`script-src 'self' 'unsafe-inline' 'nonce-${responseNonce ?? ""}'`,
			);
			expect(csp).not.toContain("'strict-dynamic'");
		});

		it("ignores incoming x-nonce and generates a fresh nonce", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			const request = new NextRequest("http://localhost/dashboard", {
				headers: { "x-nonce": "incoming-nonce" },
			});

			const response = await proxy(request);
			const responseNonce = response.headers.get("x-nonce");
			const csp = response.headers.get("content-security-policy");

			expect(responseNonce).toBeDefined();
			expect(responseNonce).not.toBe("incoming-nonce");
			expect(csp).toContain(`'nonce-${responseNonce ?? ""}'`);
		});

		it("sets CSP with nonce on request headers for SSR extraction", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			const request = new NextRequest("http://localhost/dashboard");

			const response = await proxy(request);
			const responseNonce = response.headers.get("x-nonce");
			const requestCsp = response.headers.get(
				"x-middleware-request-content-security-policy",
			);

			expect(requestCsp).toBeDefined();
			expect(requestCsp).toContain(`'nonce-${responseNonce ?? ""}'`);
			expect(requestCsp).not.toContain("'strict-dynamic'");
		});

		it("includes nonce in style-src with unsafe-inline fallback", async () => {
			mocks.isDevelopmentEnvironment = false;
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			const request = new NextRequest("http://localhost/dashboard");

			const response = await proxy(request);
			const responseNonce = response.headers.get("x-nonce");
			const csp = response.headers.get("content-security-policy");

			expect(csp).toContain(
				`style-src 'self' 'unsafe-inline' 'nonce-${responseNonce ?? ""}' https://fonts.googleapis.com`,
			);
			expect(csp).not.toContain("'unsafe-eval'");
		});

		it("adds unsafe-eval in development for debugging", async () => {
			mocks.isDevelopmentEnvironment = true;
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			const request = new NextRequest("http://localhost/dashboard");

			const response = await proxy(request);
			const csp = response.headers.get("content-security-policy");

			expect(csp).toContain("'unsafe-eval'");
			expect(csp).toContain("'unsafe-inline'");
		});
	});

	describe("authentication configuration", () => {
		it("uses secure cookie in production", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			mocks.isDevelopmentEnvironment = false;
			const request = new NextRequest("http://localhost/dashboard");

			await proxy(request);

			expect(mocks.getToken).toHaveBeenCalledWith(
				expect.objectContaining({
					secureCookie: true,
				}),
			);
		});

		it("uses insecure cookie in development", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			mocks.isDevelopmentEnvironment = true;
			const request = new NextRequest("http://localhost/dashboard");

			await proxy(request);

			expect(mocks.getToken).toHaveBeenCalledWith(
				expect.objectContaining({
					secureCookie: false,
				}),
			);
		});

		it("passes auth secret when available", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			mocks.getAuthSecret.mockReturnValue("my-secret-key");
			const request = new NextRequest("http://localhost/dashboard");

			await proxy(request);

			expect(mocks.getToken).toHaveBeenCalledWith(
				expect.objectContaining({
					secret: "my-secret-key",
				}),
			);
		});

		it("omits secret when not available", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			mocks.getAuthSecret.mockReturnValue(undefined);
			const request = new NextRequest("http://localhost/dashboard");

			await proxy(request);

			const call = mocks.getToken.mock.calls[0][0];
			expect(call).not.toHaveProperty("secret");
		});
	});

	describe("login redirect URL building", () => {
		it("does not include redirectUrl when already at /login", async () => {
			mocks.getToken.mockResolvedValueOnce(null);
			const request = new NextRequest("http://localhost/login");

			const response = await proxy(request);

			expect(response.status).toBe(200);
		});

		it("preserves query string in redirectUrl", async () => {
			mocks.getToken.mockResolvedValueOnce(null);
			const request = new NextRequest(
				"http://localhost/settings?tab=profile&expanded=true",
			);

			const response = await proxy(request);

			expect(response.status).toBe(307);
			const location = response.headers.get("location");
			expect(location).toContain("redirectUrl=");
			expect(location).toContain(
				"%2Fsettings%3Ftab%3Dprofile%26expanded%3Dtrue",
			);
		});
	});

	describe("prefix matching boundary issues", () => {
		describe("should not match similar-but-different paths", () => {
			it("does not treat /login-other as a public route", async () => {
				mocks.getToken.mockResolvedValueOnce(null);
				const request = new NextRequest("http://localhost/login-other");

				const response = await proxy(request);

				// Should redirect to login since /login-other is NOT a public route
				expect(response.status).toBe(307);
				expect(response.headers.get("location")).toContain("/login");
			});

			it("does not treat /welcome-page as a public route", async () => {
				mocks.getToken.mockResolvedValueOnce(null);
				const request = new NextRequest("http://localhost/welcome-page");

				const response = await proxy(request);

				// Should redirect to login since /welcome-page is NOT a public route
				expect(response.status).toBe(307);
				expect(response.headers.get("location")).toContain("/login");
			});

			it("does not treat /api/sentry-testing as auth-exempt", async () => {
				mocks.getToken.mockResolvedValueOnce(null);
				const request = new NextRequest("http://localhost/api/sentry-testing");

				const response = await proxy(request);

				// Should require auth since /api/sentry-testing is NOT auth-exempt
				expect(mocks.getToken).toHaveBeenCalledOnce();
				expect(response.status).toBe(307);
			});

			it("does not treat /api/whatsapp-clone as auth-exempt", async () => {
				mocks.getToken.mockResolvedValueOnce(null);
				const request = new NextRequest("http://localhost/api/whatsapp-clone");

				const response = await proxy(request);

				// Should require auth since /api/whatsapp-clone is NOT auth-exempt
				expect(mocks.getToken).toHaveBeenCalledOnce();
				expect(response.status).toBe(307);
			});
		});
	});

	describe("invite flow for authenticated users", () => {
		it("allows authenticated users to access invite pages", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			const request = new NextRequest("http://localhost/invite/abc123");

			const response = await proxy(request);

			// Authenticated users should be able to view invite pages
			// to accept new memberships or upgrades
			expect(response.status).toBe(200);
			expect(response.headers.get("location")).toBeNull();
		});

		it("allows authenticated users to access invite with query params", async () => {
			mocks.getToken.mockResolvedValueOnce({ sub: "user-123" });
			const request = new NextRequest(
				"http://localhost/invite/abc123?source=email",
			);

			const response = await proxy(request);

			// Should not redirect away from invite page
			expect(response.status).toBe(200);
			expect(response.headers.get("location")).toBeNull();
		});
	});
});
