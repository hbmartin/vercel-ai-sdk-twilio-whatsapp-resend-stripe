import type Stripe from "stripe";
import type { CreateCheckoutSessionParams } from "../../application/ports/stripe-gateway";
import type { StripeCustomerId } from "../../domain";

export interface ResolvedCustomer {
	customer: StripeCustomerId;
}

export function buildCheckoutSessionParams(params: {
	checkoutParams: CreateCheckoutSessionParams;
	resolvedCustomer: ResolvedCustomer;
	brandName?: string;
}): Stripe.Checkout.SessionCreateParams {
	const { checkoutParams, resolvedCustomer, brandName } = params;
	return {
		mode: "subscription",
		...resolvedCustomer,
		line_items: [
			{
				price: checkoutParams.stripePriceId,
				quantity: 1,
			},
		],
		subscription_data: {
			trial_period_days: checkoutParams.trialDays,
			metadata: {
				inviteToken: checkoutParams.metadata.inviteToken,
				tierId: checkoutParams.metadata.tierId,
			},
		},
		automatic_tax: {
			enabled: true,
		},
		customer_update: {
			address: "auto",
		},
		...(brandName ? { branding_settings: { display_name: brandName } } : {}),
		success_url: checkoutParams.successUrl,
		cancel_url: checkoutParams.cancelUrl,
		client_reference_id: checkoutParams.inviteId,
		expires_at: checkoutParams.expiresAtUnixSeconds,
		metadata: {
			inviteToken: checkoutParams.metadata.inviteToken,
			tierId: checkoutParams.metadata.tierId,
		},
	};
}
