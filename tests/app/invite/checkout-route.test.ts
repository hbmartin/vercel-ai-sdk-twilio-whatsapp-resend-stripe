import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/invite/[token]/checkout/route";

const mocks = vi.hoisted(() => ({
	isStripeConfigured: vi.fn(),
	getMembershipUseCasesIfConfigured: vi.fn(),
	getAppUrl: vi.fn(),
	createCheckoutSession: vi.fn(),
}));

vi.mock("@/app/composition/memberships", () => ({
	getMembershipUseCasesIfConfigured: mocks.getMembershipUseCasesIfConfigured,
}));

vi.mock("@/modules/memberships/config/server", () => ({
	isStripeConfigured: mocks.isStripeConfigured,
}));

vi.mock("@/modules/kernel/config/app-url", () => ({
	getAppUrl: mocks.getAppUrl,
}));

const VALID_TOKEN = "a".repeat(48);
const BASE_URL = "https://example.com";

function createRouteContext(token: string) {
	return { params: Promise.resolve({ token }) };
}

beforeEach(() => {
	mocks.isStripeConfigured.mockReset();
	mocks.getMembershipUseCasesIfConfigured.mockReset();
	mocks.getAppUrl.mockReset();
	mocks.createCheckoutSession.mockReset();

	mocks.isStripeConfigured.mockReturnValue(true);
	mocks.getAppUrl.mockReturnValue(BASE_URL);
	mocks.getMembershipUseCasesIfConfigured.mockReturnValue({
		createCheckoutSession: mocks.createCheckoutSession,
	});
});

describe("GET /invite/[token]/checkout", () => {
	it("redirects to Stripe checkout URL on success", async () => {
		const checkoutUrl = "https://checkout.stripe.com/c/pay_abc123";
		mocks.createCheckoutSession.mockResolvedValue({
			sessionId: "cs_test_123",
			checkoutUrl,
		});

		const response = await GET(
			new Request("https://example.com"),
			createRouteContext(VALID_TOKEN),
		);

		expect(response.status).toBe(307);
		expect(response.headers.get("location")).toBe(checkoutUrl);
	});

	it("redirects to invite page when checkout URL host is not allowlisted", async () => {
		mocks.createCheckoutSession.mockResolvedValue({
			sessionId: "cs_test_123",
			checkoutUrl: "https://evil.example/c/pay_abc123",
		});

		const response = await GET(
			new Request("https://example.com"),
			createRouteContext(VALID_TOKEN),
		);

		expect(response.status).toBe(307);
		expect(response.headers.get("location")).toBe(
			`${BASE_URL}/invite/${VALID_TOKEN}?error=untrusted_destination`,
		);
	});

	it("passes standard tier ID to createCheckoutSession", async () => {
		mocks.createCheckoutSession.mockResolvedValue({
			sessionId: "cs_test_123",
			checkoutUrl: "https://checkout.stripe.com/c/pay_abc123",
		});

		await GET(
			new Request("https://example.com"),
			createRouteContext(VALID_TOKEN),
		);

		expect(mocks.createCheckoutSession).toHaveBeenCalledWith(
			expect.objectContaining({
				tierId: "standard",
			}),
		);
	});

	it("does not pass success and cancel URLs from transport", async () => {
		mocks.createCheckoutSession.mockResolvedValue({
			sessionId: "cs_test_123",
			checkoutUrl: "https://checkout.stripe.com/c/pay_abc123",
		});

		await GET(
			new Request("https://example.com"),
			createRouteContext(VALID_TOKEN),
		);

		const callParams = mocks.createCheckoutSession.mock.calls[0]?.[0];
		expect(callParams).toBeDefined();
		expect(callParams).not.toHaveProperty("successUrl");
		expect(callParams).not.toHaveProperty("cancelUrl");
	});

	it("propagates requestId from HTTP headers", async () => {
		mocks.createCheckoutSession.mockResolvedValue({
			sessionId: "cs_test_123",
			checkoutUrl: "https://checkout.stripe.com/c/pay_abc123",
		});

		await GET(
			new Request("https://example.com", {
				headers: { "x-request-id": "req_route_123" },
			}),
			createRouteContext(VALID_TOKEN),
		);

		expect(mocks.createCheckoutSession).toHaveBeenCalledWith(
			expect.objectContaining({
				requestId: "req_route_123",
			}),
		);
	});

	it("redirects to invite page when token is too short", async () => {
		const shortToken = "short";
		const response = await GET(
			new Request("https://example.com"),
			createRouteContext(shortToken),
		);

		expect(response.status).toBe(307);
		expect(response.headers.get("location")).toBe(
			`${BASE_URL}/invite/${shortToken}?error=invalid_link`,
		);
		expect(mocks.createCheckoutSession).not.toHaveBeenCalled();
	});

	it("redirects to invite page when Stripe is not configured", async () => {
		mocks.isStripeConfigured.mockReturnValue(false);

		const response = await GET(
			new Request("https://example.com"),
			createRouteContext(VALID_TOKEN),
		);

		expect(response.status).toBe(307);
		expect(response.headers.get("location")).toBe(
			`${BASE_URL}/invite/${VALID_TOKEN}?error=not_configured`,
		);
		expect(mocks.createCheckoutSession).not.toHaveBeenCalled();
	});

	it("redirects to invite page when use cases are not available", async () => {
		mocks.getMembershipUseCasesIfConfigured.mockReturnValue(null);

		const response = await GET(
			new Request("https://example.com"),
			createRouteContext(VALID_TOKEN),
		);

		expect(response.status).toBe(307);
		expect(response.headers.get("location")).toBe(
			`${BASE_URL}/invite/${VALID_TOKEN}?error=not_configured`,
		);
	});

	it("redirects to invite page with mapped error when checkout session creation fails", async () => {
		const error = new Error("Invite expired");
		error.name = "InviteExpiredError";
		mocks.createCheckoutSession.mockRejectedValue(error);

		const response = await GET(
			new Request("https://example.com"),
			createRouteContext(VALID_TOKEN),
		);

		expect(response.status).toBe(307);
		expect(response.headers.get("location")).toBe(
			`${BASE_URL}/invite/${VALID_TOKEN}?error=expired`,
		);
	});

	it("maps ActiveSubscriptionExistsError to active_subscription", async () => {
		const error = new Error("Active subscription exists");
		error.name = "ActiveSubscriptionExistsError";
		mocks.createCheckoutSession.mockRejectedValue(error);

		const response = await GET(
			new Request("https://example.com"),
			createRouteContext(VALID_TOKEN),
		);

		expect(response.status).toBe(307);
		expect(response.headers.get("location")).toBe(
			`${BASE_URL}/invite/${VALID_TOKEN}?error=active_subscription`,
		);
	});

	it("redirects to invite page with unknown error code for unexpected failures", async () => {
		mocks.createCheckoutSession.mockRejectedValue("boom");

		const response = await GET(
			new Request("https://example.com"),
			createRouteContext(VALID_TOKEN),
		);

		expect(response.status).toBe(307);
		expect(response.headers.get("location")).toBe(
			`${BASE_URL}/invite/${VALID_TOKEN}?error=unknown`,
		);
	});
});
