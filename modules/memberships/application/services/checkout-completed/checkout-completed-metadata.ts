import {
	asInviteToken,
	asMembershipTierId,
	type MembershipTierId,
	type StripeCheckoutSessionId,
	type StripeCustomerId,
	type StripeSubscriptionId,
} from "../../../domain";
import type { StripeCheckoutSession } from "../../ports/stripe-gateway";
import type { CheckoutContext } from "./checkout-completed-types";

export interface CheckoutSessionMetadataResult {
	token: ReturnType<typeof asInviteToken>;
	tierId: MembershipTierId;
	inviteToken: string;
}

export type CheckoutSessionMetadataResolution =
	| { status: "ready"; metadata: CheckoutSessionMetadataResult }
	| { status: "missing" }
	| { status: "invalid" };

export function resolveCheckoutSessionMetadata(params: {
	ctx: CheckoutContext;
	sessionId: StripeCheckoutSessionId;
	session: StripeCheckoutSession;
}): CheckoutSessionMetadataResolution {
	const inviteToken = params.session.metadata.inviteToken;
	const tierIdRaw = params.session.metadata.tierId;
	if (!(inviteToken && tierIdRaw)) {
		params.ctx.logger.error({
			event: "memberships.process_checkout.missing_metadata",
			details: {
				sessionId: params.sessionId,
				inviteToken,
				tierId: tierIdRaw,
			},
		});
		return { status: "missing" };
	}

	try {
		return {
			status: "ready",
			metadata: {
				token: asInviteToken(inviteToken),
				tierId: asMembershipTierId(tierIdRaw),
				inviteToken,
			},
		};
	} catch (error) {
		params.ctx.logger.error({
			event: "memberships.process_checkout.invalid_metadata",
			error: error instanceof Error ? error.message : String(error),
			details: {
				sessionId: params.sessionId,
				inviteToken,
				tierId: tierIdRaw,
			},
		});
		return { status: "invalid" };
	}
}

export interface CheckoutSessionSubscriptionData {
	subscriptionId: StripeSubscriptionId;
	customerId: StripeCustomerId;
}

export function resolveCheckoutSubscriptionData(params: {
	ctx: CheckoutContext;
	sessionId: StripeCheckoutSessionId;
	session: StripeCheckoutSession;
}): CheckoutSessionSubscriptionData | null {
	const { subscriptionId, customerId } = params.session;
	if (!(subscriptionId && customerId)) {
		params.ctx.logger.error({
			event: "memberships.process_checkout.missing_subscription_data",
			details: { sessionId: params.sessionId, subscriptionId, customerId },
		});
		return null;
	}

	return { subscriptionId, customerId };
}
