import type Stripe from "stripe";
import { describe, expect, it } from "vitest";
import {
	asStripeSubscriptionId,
	StripeSubscriptionBillingPeriodMissingError,
	StripeSubscriptionCustomerMissingError,
} from "@/modules/memberships/domain";
import {
	mapStripeInvoiceStatus,
	mapStripeSubscription,
} from "@/modules/memberships/infrastructure/stripe/stripe-subscription-mapper";

function buildStripeSubscription(
	overrides: Partial<Stripe.Subscription> = {},
): Stripe.Subscription {
	return {
		id: "sub_test_123",
		status: "active",
		customer: "cus_test_123",
		items: {
			data: [
				{
					current_period_start: 1_700_000_000,
					current_period_end: 1_700_086_400,
				},
			],
		},
		trial_end: 1_700_043_200,
		canceled_at: null,
		latest_invoice: "in_test_123",
		...overrides,
	} as unknown as Stripe.Subscription;
}

describe("stripe subscription mapper", () => {
	it("maps known invoice statuses and defaults unknown to draft", () => {
		expect(mapStripeInvoiceStatus("paid")).toBe("paid");
		expect(mapStripeInvoiceStatus("void")).toBe("void");
		expect(mapStripeInvoiceStatus("not-real-status")).toBe("draft");
		expect(mapStripeInvoiceStatus(null)).toBe("draft");
	});

	it("maps stripe subscription into domain shape", () => {
		const mapped = mapStripeSubscription(
			buildStripeSubscription(),
			asStripeSubscriptionId("sub_test_123"),
		);

		expect(mapped).toEqual({
			id: "sub_test_123",
			customerId: "cus_test_123",
			status: "active",
			currentPeriodStart: new Date(1_700_000_000 * 1000),
			currentPeriodEnd: new Date(1_700_086_400 * 1000),
			trialEnd: new Date(1_700_043_200 * 1000),
			canceledAt: null,
			latestInvoiceId: "in_test_123",
		});
	});

	it("maps latest invoice id when Stripe expands invoice object", () => {
		const mapped = mapStripeSubscription(
			buildStripeSubscription({
				latest_invoice: { id: "in_obj_123" } as Stripe.Invoice,
			}),
			asStripeSubscriptionId("sub_test_123"),
		);

		expect(mapped.latestInvoiceId).toBe("in_obj_123");
	});

	it("throws when Stripe customer data is missing", () => {
		expect(() =>
			mapStripeSubscription(
				buildStripeSubscription({ customer: null }),
				asStripeSubscriptionId("sub_test_123"),
			),
		).toThrowError(StripeSubscriptionCustomerMissingError);
	});

	it("throws when Stripe billing period data is missing", () => {
		expect(() =>
			mapStripeSubscription(
				buildStripeSubscription({
					items: {
						data: [{}],
					} as unknown as Stripe.ApiList<Stripe.SubscriptionItem>,
				}),
				asStripeSubscriptionId("sub_test_123"),
			),
		).toThrowError(StripeSubscriptionBillingPeriodMissingError);
	});
});
