import {
	type E164PhoneNumber,
	toE164PhoneNumber,
} from "@/modules/kernel/domain";
import {
	CheckoutSessionNotFoundError,
	type MembershipInviteWithToken,
	type StripeCheckoutSessionId,
	StripeSubscriptionBillingPeriodMissingError,
	StripeSubscriptionCustomerMissingError,
	type StripeSubscriptionId,
	SubscriptionNotFoundError,
} from "../../../domain";
import type {
	StripeCheckoutSession,
	StripeSubscription,
} from "../../ports/stripe-gateway";
import type { CheckoutContext } from "./checkout-completed-types";

export interface FetchedStripeData {
	stripeSubscription: StripeSubscription;
	invoiceUrl: string | null;
}

export async function fetchStripeSubscription(params: {
	ctx: CheckoutContext;
	stripeSubscriptionId: StripeSubscriptionId;
	sessionId: StripeCheckoutSessionId;
}): Promise<FetchedStripeData> {
	let stripeSubscription: StripeSubscription | null;
	try {
		stripeSubscription = await params.ctx.stripeGateway.getSubscription(
			params.stripeSubscriptionId,
		);
	} catch (error) {
		if (
			error instanceof StripeSubscriptionCustomerMissingError ||
			error instanceof StripeSubscriptionBillingPeriodMissingError
		) {
			params.ctx.logger.error({
				event: "memberships.process_checkout.stripe_subscription_data_error",
				error: error.message,
				details: {
					sessionId: params.sessionId,
					stripeSubscriptionId: params.stripeSubscriptionId,
				},
			});
		}
		throw error;
	}

	if (!stripeSubscription) {
		throw new SubscriptionNotFoundError({
			stripeSubscriptionId: params.stripeSubscriptionId,
			sessionId: params.sessionId,
		});
	}

	let invoiceUrl: string | null = null;
	if (stripeSubscription.latestInvoiceId) {
		const invoice = await params.ctx.stripeGateway.getInvoice(
			stripeSubscription.latestInvoiceId,
		);
		invoiceUrl = invoice?.hostedInvoiceUrl ?? null;
	}

	return { stripeSubscription, invoiceUrl };
}

export function resolveCustomerPhone(params: {
	session: Pick<StripeCheckoutSession, "customerPhone">;
	invite: Pick<MembershipInviteWithToken, "phone">;
	logger: CheckoutContext["logger"];
}): E164PhoneNumber {
	if (params.session.customerPhone) {
		try {
			return toE164PhoneNumber(params.session.customerPhone);
		} catch {
			params.logger.warn({
				event: "memberships.process_checkout.invalid_stripe_phone",
				details: {
					stripePhone: params.session.customerPhone,
					fallbackPhone: params.invite.phone,
				},
			});
		}
	}
	return params.invite.phone;
}

export async function getCompletedCheckoutSession(params: {
	ctx: CheckoutContext;
	sessionId: StripeCheckoutSessionId;
}): Promise<StripeCheckoutSession | null> {
	const session = await params.ctx.stripeGateway.getCheckoutSession(
		params.sessionId,
	);
	if (!session) {
		throw new CheckoutSessionNotFoundError(params.sessionId);
	}

	if (session.status !== "complete") {
		params.ctx.logger.info({
			event: "memberships.process_checkout.session_not_complete",
			details: { sessionId: params.sessionId, status: session.status },
		});
		return null;
	}

	return session;
}
