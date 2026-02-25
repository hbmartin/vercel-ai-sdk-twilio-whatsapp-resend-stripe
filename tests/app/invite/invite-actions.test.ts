import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchInviteData, startCheckout } from "@/app/invite/[token]/actions";
import {
	ActiveSubscriptionExistsError,
	asStripePriceId,
	InviteAlreadyUsedError,
	InviteExpiredError,
	InviteNotFoundError,
	InviteRevokedError,
	UserAlreadyExistsError,
} from "@/modules/memberships/domain";

const mocks = vi.hoisted(() => ({
	isStripeConfigured: vi.fn(),
	getMembershipUseCasesIfConfigured: vi.fn(),
	validateInvite: vi.fn(),
	createCheckoutSession: vi.fn(),
	redirect: vi.fn(),
}));

vi.mock("@/app/composition/memberships", () => ({
	getMembershipUseCasesIfConfigured: mocks.getMembershipUseCasesIfConfigured,
}));

vi.mock("@/modules/memberships/config/server", () => ({
	isStripeConfigured: mocks.isStripeConfigured,
}));

vi.mock("next/navigation", () => ({
	redirect: mocks.redirect,
}));

beforeEach(() => {
	mocks.isStripeConfigured.mockReset();
	mocks.getMembershipUseCasesIfConfigured.mockReset();
	mocks.validateInvite.mockReset();
	mocks.createCheckoutSession.mockReset();
	mocks.redirect.mockReset();

	mocks.isStripeConfigured.mockReturnValue(true);
	mocks.getMembershipUseCasesIfConfigured.mockReturnValue({
		validateInvite: mocks.validateInvite,
		createCheckoutSession: mocks.createCheckoutSession,
	});
});

describe("fetchInviteData", () => {
	it("returns not_found when token is invalid", async () => {
		const result = await fetchInviteData({ token: "short" });

		expect(result).toEqual({
			status: "error",
			errorType: "not_found",
			errorMessage: "This invite link is invalid.",
		});
	});

	it("returns not_configured when stripe is not configured", async () => {
		mocks.isStripeConfigured.mockReturnValue(false);

		const result = await fetchInviteData({ token: "a".repeat(32) });

		expect(result).toEqual({
			status: "error",
			errorType: "not_configured",
			errorMessage: "Membership system is not configured",
		});
	});

	it("returns success with invite name and tiers", async () => {
		mocks.validateInvite.mockResolvedValue({
			invite: { name: "Nina" },
			availableTiers: [
				{
					id: "tier-basic",
					name: "Basic",
					displayPrice: "$10",
					billingPeriod: "monthly",
					trialDays: 30,
					benefits: ["Support"],
					stripePriceId: asStripePriceId("price_1"),
				},
			],
		});

		const result = await fetchInviteData({ token: "a".repeat(32) });

		expect(result).toEqual({
			status: "success",
			inviteName: "Nina",
			tiers: [
				{
					id: "tier-basic",
					name: "Basic",
					displayPrice: "$10",
					billingPeriod: "monthly",
					trialDays: 30,
					benefits: ["Support"],
					stripePriceId: asStripePriceId("price_1"),
				},
			],
		});
	});

	it("maps invite errors to error results", async () => {
		mocks.validateInvite.mockRejectedValue(new InviteExpiredError("token"));

		const expiredResult = await fetchInviteData({ token: "a".repeat(32) });

		expect(expiredResult).toEqual({
			status: "error",
			errorType: "expired",
			errorMessage: "This invite link has expired.",
		});

		mocks.validateInvite.mockRejectedValue(new InviteNotFoundError("token"));

		const notFoundResult = await fetchInviteData({ token: "a".repeat(32) });

		expect(notFoundResult).toEqual({
			status: "error",
			errorType: "not_found",
			errorMessage: "This invite link is invalid.",
		});

		mocks.validateInvite.mockRejectedValue(
			new UserAlreadyExistsError("user@example.com"),
		);

		const userExistsResult = await fetchInviteData({ token: "a".repeat(32) });

		expect(userExistsResult).toEqual({
			status: "error",
			errorType: "user_exists",
			errorMessage: "A user with this email already exists.",
		});

		mocks.validateInvite.mockRejectedValue(
			new ActiveSubscriptionExistsError("user@example.com"),
		);

		const activeSubscriptionResult = await fetchInviteData({
			token: "a".repeat(32),
		});

		expect(activeSubscriptionResult).toEqual({
			status: "error",
			errorType: "active_subscription",
			errorMessage: "An active subscription already exists for this email.",
		});

		mocks.validateInvite.mockRejectedValue(new InviteRevokedError("token"));

		const revokedResult = await fetchInviteData({ token: "a".repeat(32) });

		expect(revokedResult).toEqual({
			status: "error",
			errorType: "revoked",
			errorMessage: "This invite link has been revoked.",
		});

		mocks.validateInvite.mockRejectedValue(new InviteAlreadyUsedError("token"));

		const alreadyUsedResult = await fetchInviteData({ token: "a".repeat(32) });

		expect(alreadyUsedResult).toEqual({
			status: "error",
			errorType: "already_used",
			errorMessage: "This invite link has already been used.",
		});
	});
});

describe("startCheckout", () => {
	it("returns config error when memberships use cases are unavailable", async () => {
		mocks.getMembershipUseCasesIfConfigured.mockReturnValue(null);

		const result = await startCheckout({
			token: "a".repeat(32),
			tierId: "standard",
		});

		expect(result).toEqual({
			error: "Membership system is not configured",
		});
	});

	it("returns mapped error for known invite checkout failures", async () => {
		const error = new InviteExpiredError("token");
		mocks.createCheckoutSession.mockRejectedValue(error);

		const result = await startCheckout({
			token: "a".repeat(32),
			tierId: "standard",
		});

		expect(result).toEqual({
			error: "This invite has expired",
		});
		expect(mocks.redirect).not.toHaveBeenCalled();
	});

	it("returns mapped error when checkout is blocked by active subscription", async () => {
		mocks.createCheckoutSession.mockRejectedValue(
			new ActiveSubscriptionExistsError("user@example.com"),
		);

		const result = await startCheckout({
			token: "a".repeat(32),
			tierId: "standard",
		});

		expect(result).toEqual({
			error: "An active subscription already exists for this email.",
		});
		expect(mocks.redirect).not.toHaveBeenCalled();
	});

	it("returns generic error for unexpected failures", async () => {
		mocks.createCheckoutSession.mockRejectedValue("unexpected");

		const result = await startCheckout({
			token: "a".repeat(32),
			tierId: "standard",
		});

		expect(result).toEqual({
			error: "An error occurred. Please try again.",
		});
		expect(mocks.redirect).not.toHaveBeenCalled();
	});

	it("calls redirect after checkout session creation", async () => {
		const redirectSignal = new Error("NEXT_REDIRECT");
		mocks.redirect.mockImplementation(() => {
			throw redirectSignal;
		});
		mocks.createCheckoutSession.mockResolvedValue({
			sessionId: "cs_123",
			checkoutUrl: "https://checkout.stripe.com/c/pay_123",
		});

		await expect(
			startCheckout({
				token: "a".repeat(32),
				tierId: "standard",
			}),
		).rejects.toBe(redirectSignal);

		expect(mocks.createCheckoutSession).toHaveBeenCalledWith({
			token: "a".repeat(32),
			tierId: "standard",
		});
		expect(mocks.redirect).toHaveBeenCalledWith(
			"https://checkout.stripe.com/c/pay_123",
		);
	});

	it("returns an error when checkout URL host is not allowlisted", async () => {
		mocks.createCheckoutSession.mockResolvedValue({
			sessionId: "cs_123",
			checkoutUrl: "https://evil.example/c/pay_123",
		});

		const result = await startCheckout({
			token: "a".repeat(32),
			tierId: "standard",
		});

		expect(result).toEqual({
			error: "An error occurred. Please try again.",
		});
		expect(mocks.redirect).not.toHaveBeenCalled();
	});
});
