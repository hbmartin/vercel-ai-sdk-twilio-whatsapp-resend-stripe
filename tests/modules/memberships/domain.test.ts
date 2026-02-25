import { describe, expect, it } from "vitest";
import {
	asInviteId,
	asInviteToken,
	asMembershipTierId,
	asStripeCheckoutSessionId,
	asStripeCustomerId,
	asStripeEventId,
	asStripeIdempotencyKey,
	asStripeSubscriptionId,
	assertCanUseInvite,
	InviteAlreadyUsedError,
	InviteExpiredError,
	InviteRevokedError,
	isInviteCompleted,
	isInviteExpired,
	isInvitePending,
	isInviteRevoked,
	isSubscriptionActive,
	type MembershipInvite,
	type MembershipSubscription,
	resolveEffectiveTrialDays,
} from "@/modules/memberships/domain";

describe("domain/ids", () => {
	describe("asInviteId", () => {
		it("returns valid invite id", () => {
			const id = asInviteId("test-invite-id");
			expect(id).toBe("test-invite-id");
		});

		it("throws on empty string", () => {
			expect(() => asInviteId("")).toThrow(
				"InviteId must be a non-empty string",
			);
		});
	});

	describe("asInviteToken", () => {
		it("returns valid token with 32+ chars", () => {
			const token = asInviteToken("a".repeat(32));
			expect(token).toBe("a".repeat(32));
		});

		it("throws on short token", () => {
			expect(() => asInviteToken("short")).toThrow(
				"InviteToken must be at least 32 characters",
			);
		});
	});

	describe("asStripeCustomerId", () => {
		it("returns valid customer id with cus_ prefix", () => {
			const id = asStripeCustomerId("cus_test123");
			expect(id).toBe("cus_test123");
		});

		it("throws on invalid prefix", () => {
			expect(() => asStripeCustomerId("invalid_123")).toThrow(
				'StripeCustomerId must start with "cus_"',
			);
		});
	});

	describe("asStripeSubscriptionId", () => {
		it("returns valid subscription id with sub_ prefix", () => {
			const id = asStripeSubscriptionId("sub_test123");
			expect(id).toBe("sub_test123");
		});

		it("throws on invalid prefix", () => {
			expect(() => asStripeSubscriptionId("invalid_123")).toThrow(
				'StripeSubscriptionId must start with "sub_"',
			);
		});
	});

	describe("asStripeEventId", () => {
		it("returns valid event id with evt_ prefix", () => {
			const id = asStripeEventId("evt_test123");
			expect(id).toBe("evt_test123");
		});

		it("throws on invalid prefix", () => {
			expect(() => asStripeEventId("invalid_123")).toThrow(
				'StripeEventId must start with "evt_"',
			);
		});
	});

	describe("asStripeCheckoutSessionId", () => {
		it("returns valid session id with cs_ prefix", () => {
			const id = asStripeCheckoutSessionId("cs_test123");
			expect(id).toBe("cs_test123");
		});

		it("throws on invalid prefix", () => {
			expect(() => asStripeCheckoutSessionId("invalid_123")).toThrow(
				'StripeCheckoutSessionId must start with "cs_"',
			);
		});
	});

	describe("asStripeIdempotencyKey", () => {
		it("returns valid key within Stripe length limits", () => {
			const key = asStripeIdempotencyKey("idem_key_123");
			expect(key).toBe("idem_key_123");
		});

		it("throws on empty string", () => {
			expect(() => asStripeIdempotencyKey("")).toThrow(
				"StripeIdempotencyKey must be a non-empty string",
			);
		});

		it("throws when key exceeds Stripe length limits", () => {
			expect(() => asStripeIdempotencyKey("a".repeat(256))).toThrow(
				"StripeIdempotencyKey must be at most 255 characters",
			);
		});
	});

	describe("asMembershipTierId", () => {
		it("returns valid tier id", () => {
			const id = asMembershipTierId("standard");
			expect(id).toBe("standard");
		});

		it("throws on empty string", () => {
			expect(() => asMembershipTierId("")).toThrow(
				"MembershipTierId must be a non-empty string",
			);
		});
	});
});

describe("domain/invite", () => {
	const defaultToken = asInviteToken("a".repeat(48));
	const createInvite = (
		overrides: Partial<MembershipInvite> = {},
	): MembershipInvite => ({
		id: asInviteId("test-id"),
		token: defaultToken,
		email: "test@example.com",
		name: "Test User",
		phone: "+15551234567",
		status: "pre_payment",
		stripeCustomerId: null,
		stripeCheckoutSessionId: null,
		trialDaysOverride: null,
		expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
		completedAt: null,
		revokedAt: null,
		createdAt: new Date(),
		createdBy: null,
		...overrides,
	});

	describe("isInvitePending", () => {
		it("returns true for pending status", () => {
			const invite = createInvite({ status: "pre_payment" });
			expect(isInvitePending(invite)).toBe(true);
		});

		it("returns true for payment_link_sending status", () => {
			const invite = createInvite({ status: "payment_link_sending" });
			expect(isInvitePending(invite)).toBe(true);
		});

		it("returns false for completed status", () => {
			const invite = createInvite({ status: "active" });
			expect(isInvitePending(invite)).toBe(false);
		});
	});

	describe("isInviteExpired", () => {
		it("returns true for expired status", () => {
			const invite = createInvite({ status: "expired" });
			expect(isInviteExpired(invite, new Date())).toBe(true);
		});

		it("returns true when expiresAt is in the past", () => {
			const pastDate = new Date(Date.now() - 1000);
			const invite = createInvite({ expiresAt: pastDate });
			expect(isInviteExpired(invite, new Date())).toBe(true);
		});

		it("returns false when expiresAt is in the future", () => {
			const futureDate = new Date(Date.now() + 1000);
			const invite = createInvite({ expiresAt: futureDate });
			expect(isInviteExpired(invite, new Date())).toBe(false);
		});
	});

	describe("isInviteRevoked", () => {
		it("returns true for revoked status", () => {
			const invite = createInvite({ status: "revoked" });
			expect(isInviteRevoked(invite)).toBe(true);
		});

		it("returns true when revokedAt is set", () => {
			const invite = createInvite({ revokedAt: new Date() });
			expect(isInviteRevoked(invite)).toBe(true);
		});

		it("returns false for pending invite", () => {
			const invite = createInvite();
			expect(isInviteRevoked(invite)).toBe(false);
		});
	});

	describe("isInviteCompleted", () => {
		it("returns true for completed status", () => {
			const invite = createInvite({ status: "active" });
			expect(isInviteCompleted(invite)).toBe(true);
		});

		it("returns true when completedAt is set", () => {
			const invite = createInvite({ completedAt: new Date() });
			expect(isInviteCompleted(invite)).toBe(true);
		});

		it("returns false for pending invite", () => {
			const invite = createInvite();
			expect(isInviteCompleted(invite)).toBe(false);
		});
	});

	describe("assertCanUseInvite", () => {
		it("does not throw for valid pending invite", () => {
			const invite = createInvite();
			expect(() =>
				assertCanUseInvite(invite, defaultToken, new Date()),
			).not.toThrow();
		});

		it("throws InviteExpiredError for expired invite", () => {
			const pastDate = new Date(Date.now() - 1000);
			const invite = createInvite({ expiresAt: pastDate });
			expect(() =>
				assertCanUseInvite(invite, defaultToken, new Date()),
			).toThrow(InviteExpiredError);
		});

		it("throws InviteRevokedError for revoked invite", () => {
			const invite = createInvite({ status: "revoked" });
			expect(() =>
				assertCanUseInvite(invite, defaultToken, new Date()),
			).toThrow(InviteRevokedError);
		});

		it("throws InviteAlreadyUsedError for completed invite", () => {
			const invite = createInvite({ status: "active" });
			expect(() =>
				assertCanUseInvite(invite, defaultToken, new Date()),
			).toThrow(InviteAlreadyUsedError);
		});

		it("throws InviteRevokedError for invite with revokedAt set", () => {
			const invite = createInvite({ revokedAt: new Date() });
			expect(() =>
				assertCanUseInvite(invite, defaultToken, new Date()),
			).toThrow(InviteRevokedError);
		});

		it("throws InviteAlreadyUsedError for invite with completedAt set", () => {
			const invite = createInvite({ completedAt: new Date() });
			expect(() =>
				assertCanUseInvite(invite, defaultToken, new Date()),
			).toThrow(InviteAlreadyUsedError);
		});
	});

	describe("resolveEffectiveTrialDays", () => {
		it("returns tier default when invite override is null", () => {
			expect(
				resolveEffectiveTrialDays(
					{
						trialDaysOverride: null,
					},
					30,
				),
			).toBe(30);
		});

		it("returns invite override when set", () => {
			expect(
				resolveEffectiveTrialDays(
					{
						trialDaysOverride: 14,
					},
					30,
				),
			).toBe(14);
		});
	});
});

describe("domain/subscription", () => {
	const createSubscription = (
		overrides: Partial<MembershipSubscription> = {},
	): MembershipSubscription =>
		({
			id: "test-sub-id",
			userId: "test-user-id",
			inviteId: null,
			stripeSubscriptionId: "sub_test123",
			stripeCustomerId: "cus_test123",
			stripeInvoiceId: null,
			stripeInvoiceUrl: null,
			status: "active",
			tierId: "standard",
			currentPeriodStart: new Date(),
			currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
			trialEnd: null,
			canceledAt: null,
			createdAt: new Date(),
			updatedAt: new Date(),
			...overrides,
		}) as MembershipSubscription;

	describe("isSubscriptionActive", () => {
		it("returns true for active status", () => {
			const sub = createSubscription({ status: "active" });
			expect(isSubscriptionActive(sub)).toBe(true);
		});

		it("returns true for trialing status", () => {
			const sub = createSubscription({ status: "trialing" });
			expect(isSubscriptionActive(sub)).toBe(true);
		});

		it("returns false for canceled status", () => {
			const sub = createSubscription({ status: "canceled" });
			expect(isSubscriptionActive(sub)).toBe(false);
		});
	});
});
