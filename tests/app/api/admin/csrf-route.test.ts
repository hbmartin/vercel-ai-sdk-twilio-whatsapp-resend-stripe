import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/admin/csrf/route";
import { getCsrfCookieName } from "@/modules/kernel/transport";

/**
 * Create a valid CSRF cookie value (token|hash) for testing.
 */
function createTestCsrfCookie(token: string): string {
	const secret = process.env.CSRF_HMAC_KEY;
	if (!secret) {
		throw new Error("CSRF_HMAC_KEY must be set in test setup");
	}
	const hash = createHmac("sha256", secret).update(token).digest("base64url");
	return `${token}|${hash}`;
}

const mocks = vi.hoisted(() => ({
	auth: vi.fn((handler) => handler),
	verifyAdminAuth: vi.fn(),
}));

vi.mock("@/app/(auth)/auth", () => ({
	auth: mocks.auth,
}));

vi.mock("@/modules/admin/transport/verify-admin-auth", () => ({
	verifyAdminAuth: mocks.verifyAdminAuth,
	isAdminAuthSuccess: (result: unknown) => !(result instanceof Response),
}));

interface AuthSession {
	user: {
		id: string;
	};
}

const buildAuthSession = (id: string): AuthSession => ({ user: { id } });

const withAuth = (request: Request, auth: AuthSession | null) =>
	Object.assign(request, { auth });

beforeEach(() => {
	mocks.auth.mockReset();
	mocks.auth.mockImplementation((handler) => handler);
	mocks.verifyAdminAuth.mockReset();
	mocks.verifyAdminAuth.mockResolvedValue({
		actorUserId: "user-1",
		adminUseCases: {},
	});
});

describe("admin csrf API", () => {
	it("returns 401 when unauthenticated", async () => {
		mocks.verifyAdminAuth.mockResolvedValueOnce(
			new Response(JSON.stringify({ message: "Unauthorized" }), {
				status: 401,
				headers: { "content-type": "application/json" },
			}),
		);

		const response = await GET(
			withAuth(new Request("http://localhost/api/admin/csrf"), null),
		);

		expect(response.status).toBe(401);
	});

	it("returns 403 when authenticated user lacks admin access permission", async () => {
		mocks.verifyAdminAuth.mockResolvedValueOnce(
			new Response(JSON.stringify({ message: "Forbidden" }), {
				status: 403,
				headers: { "content-type": "application/json" },
			}),
		);

		const response = await GET(
			withAuth(
				new Request("http://localhost/api/admin/csrf"),
				buildAuthSession("user-1"),
			),
		);

		expect(response.status).toBe(403);
	});

	it("returns a csrf token and sets cookie when missing", async () => {
		const response = await GET(
			withAuth(
				new Request("http://localhost/api/admin/csrf"),
				buildAuthSession("user-1"),
			),
		);

		expect(response.status).toBe(200);
		const body = await response.json();
		expect(body.csrfToken).toBeDefined();
		expect(response.headers.get("set-cookie")).toContain(getCsrfCookieName());
		expect(mocks.verifyAdminAuth).toHaveBeenCalledWith({
			session: buildAuthSession("user-1"),
			requiredPermission: "admin:access:read",
		});
	});

	it("reuses existing csrf cookie without setting a new one", async () => {
		const token = "csrf-token";
		const csrfCookieValue = createTestCsrfCookie(token);
		const response = await GET(
			withAuth(
				new Request("http://localhost/api/admin/csrf", {
					headers: {
						cookie: `${getCsrfCookieName()}=${csrfCookieValue}`,
					},
				}),
				buildAuthSession("user-1"),
			),
		);

		expect(response.status).toBe(200);
		const body = await response.json();
		expect(body.csrfToken).toBe(token);
		expect(response.headers.get("set-cookie")).toBeNull();
	});
});
