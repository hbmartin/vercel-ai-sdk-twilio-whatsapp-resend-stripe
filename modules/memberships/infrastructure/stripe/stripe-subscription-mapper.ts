import type Stripe from "stripe";
import type {
	StripeInvoiceStatus,
	StripeSubscription,
} from "../../application/ports/stripe-gateway";
import type { StripeCustomerId, SubscriptionStatus } from "../../domain";
import {
	asStripeCustomerId,
	asStripeSubscriptionId,
	StripeSubscriptionBillingPeriodMissingError,
	StripeSubscriptionCustomerMissingError,
	type StripeSubscriptionId,
} from "../../domain";

const STRIPE_INVOICE_STATUSES: Record<string, StripeInvoiceStatus> = {
	draft: "draft",
	open: "open",
	paid: "paid",
	uncollectible: "uncollectible",
	void: "void",
};

export function mapStripeSubscriptionStatus(
	status: Stripe.Subscription.Status,
): SubscriptionStatus {
	const statusMap: Record<Stripe.Subscription.Status, SubscriptionStatus> = {
		trialing: "trialing",
		active: "active",
		past_due: "past_due",
		canceled: "canceled",
		unpaid: "unpaid",
		incomplete: "incomplete",
		incomplete_expired: "incomplete_expired",
		paused: "paused",
	};
	return statusMap[status] ?? "incomplete";
}

export function mapStripeInvoiceStatus(
	status: string | null | undefined,
): StripeInvoiceStatus {
	return status ? (STRIPE_INVOICE_STATUSES[status] ?? "draft") : "draft";
}

function toDateFromUnixSeconds(value: number | null | undefined): Date | null {
	if (value === null || value === undefined) {
		return null;
	}
	return new Date(value * 1000);
}

function resolveSubscriptionCustomerId(
	subscription: Stripe.Subscription,
	subscriptionId: StripeSubscriptionId,
): StripeCustomerId {
	if (typeof subscription.customer === "string") {
		return asStripeCustomerId(subscription.customer);
	}
	if (
		subscription.customer &&
		typeof subscription.customer === "object" &&
		"id" in subscription.customer
	) {
		return asStripeCustomerId(subscription.customer.id);
	}
	throw new StripeSubscriptionCustomerMissingError(subscriptionId);
}

function resolveSubscriptionBillingPeriod(
	subscription: Stripe.Subscription,
	subscriptionId: StripeSubscriptionId,
): { currentPeriodStart: Date; currentPeriodEnd: Date } {
	const firstItem = subscription.items.data[0];
	const currentPeriodStart = firstItem?.current_period_start;
	const currentPeriodEnd = firstItem?.current_period_end;

	if (currentPeriodStart === undefined || currentPeriodEnd === undefined) {
		throw new StripeSubscriptionBillingPeriodMissingError(
			subscriptionId,
			currentPeriodStart,
			currentPeriodEnd,
		);
	}

	return {
		currentPeriodStart: new Date(currentPeriodStart * 1000),
		currentPeriodEnd: new Date(currentPeriodEnd * 1000),
	};
}

function resolveLatestInvoiceId(
	subscription: Stripe.Subscription,
): string | null {
	if (typeof subscription.latest_invoice === "string") {
		return subscription.latest_invoice;
	}
	return subscription.latest_invoice?.id ?? null;
}

export function mapStripeSubscription(
	subscription: Stripe.Subscription,
	subscriptionId: StripeSubscriptionId,
): StripeSubscription {
	const { currentPeriodStart, currentPeriodEnd } =
		resolveSubscriptionBillingPeriod(subscription, subscriptionId);

	return {
		id: asStripeSubscriptionId(subscription.id),
		customerId: resolveSubscriptionCustomerId(subscription, subscriptionId),
		status: mapStripeSubscriptionStatus(subscription.status),
		currentPeriodStart,
		currentPeriodEnd,
		trialEnd: toDateFromUnixSeconds(subscription.trial_end),
		canceledAt: toDateFromUnixSeconds(subscription.canceled_at),
		latestInvoiceId: resolveLatestInvoiceId(subscription),
	};
}
