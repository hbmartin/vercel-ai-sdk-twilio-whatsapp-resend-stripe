import { describe, expect, it } from "vitest";
import {
	asInviteId,
	asInviteToken,
	asMembershipTierId,
	asStripeIdempotencyKey,
	asStripePriceId,
} from "@/modules/memberships/domain";
import { buildCheckoutSessionParams } from "@/modules/memberships/infrastructure/stripe/stripe-checkout-session-params-mapper";

describe("stripe checkout session params mapper", () => {
	it("maps checkout params into Stripe session create params", () => {
		const result = buildCheckoutSessionParams({
			checkoutParams: {
				customerEmail: "member@example.com",
				customerName: "Member",
				customerPhone: "+15555550123",
				stripePriceId: asStripePriceId("price_123"),
				trialDays: 14,
				successUrl: "https://example.com/success",
				cancelUrl: "https://example.com/cancel",
				inviteId: asInviteId("invite_123"),
				metadata: {
					inviteToken: asInviteToken(`token_${"a".repeat(32)}`),
					tierId: asMembershipTierId("standard"),
				},
				existingCustomerId: undefined,
				idempotencyKey: asStripeIdempotencyKey(
					`membership-checkout:${"x".repeat(45)}`,
				),
				expiresAtUnixSeconds: 1_770_000_000,
			},
			resolvedCustomer: {
				customer: "cus_123",
			},
			brandName: "COOLHAUS",
		});

		expect(result).toMatchObject({
			mode: "subscription",
			customer: "cus_123",
			automatic_tax: { enabled: true },
			customer_update: { address: "auto" },
			line_items: [{ price: "price_123", quantity: 1 }],
			subscription_data: {
				trial_period_days: 14,
				metadata: {
					inviteToken: `token_${"a".repeat(32)}`,
					tierId: "standard",
				},
			},
			success_url: "https://example.com/success",
			cancel_url: "https://example.com/cancel",
			client_reference_id: "invite_123",
			expires_at: 1_770_000_000,
			branding_settings: {
				display_name: "COOLHAUS",
			},
			metadata: {
				inviteToken: `token_${"a".repeat(32)}`,
				tierId: "standard",
			},
		});
	});

	it("omits branding settings when brand is not provided", () => {
		const result = buildCheckoutSessionParams({
			checkoutParams: {
				customerEmail: "member@example.com",
				stripePriceId: asStripePriceId("price_123"),
				trialDays: 0,
				successUrl: "https://example.com/success",
				cancelUrl: "https://example.com/cancel",
				metadata: {
					inviteToken: asInviteToken(`token_${"b".repeat(32)}`),
					tierId: asMembershipTierId("premium"),
				},
				idempotencyKey: asStripeIdempotencyKey(
					`membership-checkout:${"y".repeat(45)}`,
				),
				expiresAtUnixSeconds: 1_770_000_100,
			},
			resolvedCustomer: {
				customer: "cus_456",
			},
		});

		expect(result).not.toHaveProperty("branding_settings");
	});
});
