import type Stripe from "stripe";

export type CheckoutSessionPayload = Stripe.Checkout.Session;
export type SubscriptionPayload = Stripe.Subscription;
export type InvoicePayload = Stripe.Invoice;
export type DisputePayload = Stripe.Dispute;
export type EarlyFraudWarningPayload = Stripe.Radar.EarlyFraudWarning;
export type ReviewPayload = Stripe.Review;
export type PaymentMethodPayload = Stripe.PaymentMethod;

export type ParsedStripeEvent =
	| {
			kind: "handled";
			eventType: "checkout.session.completed";
			dispatchHandler: "processCheckoutCompleted";
			safePayload: Record<string, unknown>;
			data: CheckoutSessionPayload;
	  }
	| {
			kind: "handled";
			eventType: "checkout.session.expired";
			dispatchHandler: "expireCheckoutSessionInvite";
			safePayload: Record<string, unknown>;
			data: CheckoutSessionPayload;
	  }
	| {
			kind: "handled";
			eventType: "customer.subscription.created";
			dispatchHandler: "syncSubscriptionStatus";
			safePayload: Record<string, unknown>;
			data: SubscriptionPayload;
	  }
	| {
			kind: "handled";
			eventType: "customer.subscription.updated";
			dispatchHandler: "syncSubscriptionStatus";
			safePayload: Record<string, unknown>;
			data: SubscriptionPayload;
	  }
	| {
			kind: "handled";
			eventType: "customer.subscription.deleted";
			dispatchHandler: "syncSubscriptionStatus";
			safePayload: Record<string, unknown>;
			data: SubscriptionPayload;
	  }
	| {
			kind: "handled";
			eventType: "customer.subscription.trial_will_end";
			dispatchHandler: "syncSubscriptionStatus";
			safePayload: Record<string, unknown>;
			data: SubscriptionPayload;
	  }
	| {
			kind: "handled";
			eventType: "invoice.paid";
			dispatchHandler: "syncSubscriptionStatus";
			safePayload: Record<string, unknown>;
			data: InvoicePayload;
	  }
	| {
			kind: "handled";
			eventType: "invoice.payment_failed";
			dispatchHandler: "syncSubscriptionStatus";
			safePayload: Record<string, unknown>;
			data: InvoicePayload;
	  }
	| {
			kind: "handled";
			eventType: "customer.subscription.paused";
			dispatchHandler: "syncSubscriptionStatus";
			safePayload: Record<string, unknown>;
			data: SubscriptionPayload;
	  }
	| {
			kind: "handled";
			eventType: "customer.subscription.resumed";
			dispatchHandler: "syncSubscriptionStatus";
			safePayload: Record<string, unknown>;
			data: SubscriptionPayload;
	  }
	| {
			kind: "handled";
			eventType: "invoice.payment_action_required";
			dispatchHandler: "syncSubscriptionStatus";
			safePayload: Record<string, unknown>;
			data: InvoicePayload;
	  }
	| {
			kind: "handled";
			eventType: "invoice.finalization_failed";
			dispatchHandler: "syncSubscriptionStatus";
			safePayload: Record<string, unknown>;
			data: InvoicePayload;
	  }
	| {
			kind: "handled";
			eventType: "charge.dispute.created";
			dispatchHandler: "logStripeAlert";
			safePayload: Record<string, unknown>;
			data: DisputePayload;
	  }
	| {
			kind: "handled";
			eventType: "charge.dispute.closed";
			dispatchHandler: "logStripeAlert";
			safePayload: Record<string, unknown>;
			data: DisputePayload;
	  }
	| {
			kind: "handled";
			eventType: "radar.early_fraud_warning.created";
			dispatchHandler: "logStripeAlert";
			safePayload: Record<string, unknown>;
			data: EarlyFraudWarningPayload;
	  }
	| {
			kind: "handled";
			eventType: "review.opened";
			dispatchHandler: "logStripeAlert";
			safePayload: Record<string, unknown>;
			data: ReviewPayload;
	  }
	| {
			kind: "handled";
			eventType: "review.closed";
			dispatchHandler: "logStripeAlert";
			safePayload: Record<string, unknown>;
			data: ReviewPayload;
	  }
	| {
			kind: "handled";
			eventType: "invoice.upcoming";
			dispatchHandler: "logStripeAlert";
			safePayload: Record<string, unknown>;
			data: InvoicePayload;
	  }
	| {
			kind: "handled";
			eventType: "payment_method.automatically_updated";
			dispatchHandler: "logStripeAlert";
			safePayload: Record<string, unknown>;
			data: PaymentMethodPayload;
	  }
	| {
			kind: "unhandled";
			eventType: string;
			dispatchHandler: "unhandled";
			safePayload: Record<string, unknown>;
	  };

export type HandledStripeEvent = Extract<
	ParsedStripeEvent,
	{ kind: "handled" }
>;

export function resolveInvoiceSubscriptionId(
	invoice: InvoicePayload,
): string | undefined {
	const nestedSubscription = invoice.parent?.subscription_details?.subscription;
	if (typeof nestedSubscription === "string") {
		return nestedSubscription;
	}
	if (nestedSubscription?.id) {
		return nestedSubscription.id;
	}

	// Maintain compatibility with legacy invoice payloads that still include
	// a top-level `subscription` field.
	const legacySubscription = Reflect.get(invoice, "subscription");
	if (typeof legacySubscription === "string") {
		return legacySubscription;
	}
	if (
		legacySubscription &&
		typeof legacySubscription === "object" &&
		"id" in legacySubscription
	) {
		const subscriptionId = Reflect.get(legacySubscription, "id");
		if (typeof subscriptionId === "string") {
			return subscriptionId;
		}
	}

	return undefined;
}

function parseCheckoutCompletedEvent(
	event: Extract<Stripe.Event, { type: "checkout.session.completed" }>,
): ParsedStripeEvent {
	const session = event.data.object;
	return {
		kind: "handled",
		eventType: "checkout.session.completed",
		dispatchHandler: "processCheckoutCompleted",
		safePayload: { sessionId: session.id, mode: session.mode },
		data: session,
	};
}

function parseCheckoutExpiredEvent(
	event: Extract<Stripe.Event, { type: "checkout.session.expired" }>,
): ParsedStripeEvent {
	const session = event.data.object;
	return {
		kind: "handled",
		eventType: "checkout.session.expired",
		dispatchHandler: "expireCheckoutSessionInvite",
		safePayload: {
			sessionId: session.id,
			mode: session.mode,
			inviteTokenPresent: session.metadata?.["inviteToken"] !== undefined,
		},
		data: session,
	};
}

function parseSubscriptionEvent(
	eventType:
		| "customer.subscription.created"
		| "customer.subscription.updated"
		| "customer.subscription.deleted"
		| "customer.subscription.trial_will_end"
		| "customer.subscription.paused"
		| "customer.subscription.resumed",
	event: Extract<
		Stripe.Event,
		{
			type:
				| "customer.subscription.created"
				| "customer.subscription.updated"
				| "customer.subscription.deleted"
				| "customer.subscription.trial_will_end"
				| "customer.subscription.paused"
				| "customer.subscription.resumed";
		}
	>,
): ParsedStripeEvent {
	const subscription = event.data.object;
	const safePayload =
		eventType === "customer.subscription.trial_will_end"
			? {
					subscriptionId: subscription.id,
					trialEndsAtEpochSeconds:
						typeof subscription.trial_end === "number"
							? subscription.trial_end
							: undefined,
				}
			: { subscriptionId: subscription.id };
	return {
		kind: "handled",
		eventType,
		dispatchHandler: "syncSubscriptionStatus",
		safePayload,
		data: subscription,
	};
}

function parseInvoiceEvent(
	eventType:
		| "invoice.paid"
		| "invoice.payment_failed"
		| "invoice.payment_action_required"
		| "invoice.finalization_failed",
	event: Extract<
		Stripe.Event,
		{
			type:
				| "invoice.paid"
				| "invoice.payment_failed"
				| "invoice.payment_action_required"
				| "invoice.finalization_failed";
		}
	>,
): ParsedStripeEvent {
	const invoice = event.data.object;
	return {
		kind: "handled",
		eventType,
		dispatchHandler: "syncSubscriptionStatus",
		safePayload: {
			invoiceId: invoice.id,
			subscriptionId: resolveInvoiceSubscriptionId(invoice),
		},
		data: invoice,
	};
}

function parseDisputeEvent(
	eventType: "charge.dispute.created" | "charge.dispute.closed",
	event: Extract<
		Stripe.Event,
		{ type: "charge.dispute.created" | "charge.dispute.closed" }
	>,
): ParsedStripeEvent {
	const dispute = event.data.object;
	const chargeId =
		typeof dispute.charge === "string" ? dispute.charge : dispute.charge.id;
	return {
		kind: "handled",
		eventType,
		dispatchHandler: "logStripeAlert",
		safePayload: {
			objectId: dispute.id,
			disputeId: dispute.id,
			chargeId,
			reason: dispute.reason,
			amount: dispute.amount,
			currency: dispute.currency,
			status: dispute.status,
		},
		data: dispute,
	};
}

function parseEarlyFraudWarningEvent(
	event: Extract<Stripe.Event, { type: "radar.early_fraud_warning.created" }>,
): ParsedStripeEvent {
	const warning = event.data.object;
	const chargeId =
		typeof warning.charge === "string" ? warning.charge : warning.charge.id;
	return {
		kind: "handled",
		eventType: "radar.early_fraud_warning.created",
		dispatchHandler: "logStripeAlert",
		safePayload: {
			objectId: warning.id,
			warningId: warning.id,
			chargeId,
			fraudType: warning.fraud_type,
		},
		data: warning,
	};
}

function parseReviewEvent(
	eventType: "review.opened" | "review.closed",
	event: Extract<Stripe.Event, { type: "review.opened" | "review.closed" }>,
): ParsedStripeEvent {
	const review = event.data.object;
	return {
		kind: "handled",
		eventType,
		dispatchHandler: "logStripeAlert",
		safePayload: {
			objectId: review.id,
			reviewId: review.id,
			reason: review.reason,
			closedReason: review.closed_reason ?? undefined,
		},
		data: review,
	};
}

function parseInvoiceUpcomingEvent(
	event: Extract<Stripe.Event, { type: "invoice.upcoming" }>,
): ParsedStripeEvent {
	// invoice.upcoming has no invoice ID per Stripe docs; use customerId as objectId
	const invoice = event.data.object;
	const customerId =
		typeof invoice.customer === "string"
			? invoice.customer
			: invoice.customer?.id;
	return {
		kind: "handled",
		eventType: "invoice.upcoming",
		dispatchHandler: "logStripeAlert",
		safePayload: {
			objectId: customerId,
			customerId,
			subscriptionId: resolveInvoiceSubscriptionId(invoice),
		},
		data: invoice,
	};
}

function parsePaymentMethodUpdatedEvent(
	event: Extract<
		Stripe.Event,
		{ type: "payment_method.automatically_updated" }
	>,
): ParsedStripeEvent {
	const pm = event.data.object;
	const customerId =
		typeof pm.customer === "string"
			? pm.customer
			: (pm.customer?.id ?? undefined);
	return {
		kind: "handled",
		eventType: "payment_method.automatically_updated",
		dispatchHandler: "logStripeAlert",
		safePayload: {
			objectId: pm.id,
			paymentMethodId: pm.id,
			type: pm.type,
			customerId,
		},
		data: pm,
	};
}

function resolveEventObjectId(
	object: Stripe.Event.Data.Object,
): string | undefined {
	if (typeof object !== "object" || object === null) {
		return undefined;
	}
	const objectId = Reflect.get(object, "id");
	if (typeof objectId === "string" && objectId.length > 0) {
		return objectId;
	}
	return undefined;
}

function parseUnhandledEvent(event: Stripe.Event): ParsedStripeEvent {
	const objectId = resolveEventObjectId(event.data.object);
	if (objectId) {
		return {
			kind: "unhandled",
			eventType: event.type,
			dispatchHandler: "unhandled",
			safePayload: { objectId },
		};
	}
	return {
		kind: "unhandled",
		eventType: event.type,
		dispatchHandler: "unhandled",
		safePayload: { eventType: event.type },
	};
}

export function parseStripeEventForDispatch(
	event: Stripe.Event,
): ParsedStripeEvent {
	if (typeof event.data.object !== "object" || event.data.object === null) {
		return {
			kind: "unhandled",
			eventType: event.type,
			dispatchHandler: "unhandled",
			safePayload: { eventType: event.type },
		};
	}

	switch (event.type) {
		case "checkout.session.completed":
			return parseCheckoutCompletedEvent(event);
		case "checkout.session.expired":
			return parseCheckoutExpiredEvent(event);
		case "customer.subscription.created":
		case "customer.subscription.updated":
		case "customer.subscription.deleted":
		case "customer.subscription.trial_will_end":
			return parseSubscriptionEvent(event.type, event);
		case "invoice.paid":
		case "invoice.payment_failed":
		case "invoice.payment_action_required":
		case "invoice.finalization_failed":
			return parseInvoiceEvent(event.type, event);
		case "customer.subscription.paused":
		case "customer.subscription.resumed":
			return parseSubscriptionEvent(event.type, event);
		case "charge.dispute.created":
		case "charge.dispute.closed":
			return parseDisputeEvent(event.type, event);
		case "radar.early_fraud_warning.created":
			return parseEarlyFraudWarningEvent(event);
		case "review.opened":
		case "review.closed":
			return parseReviewEvent(event.type, event);
		case "invoice.upcoming":
			return parseInvoiceUpcomingEvent(event);
		case "payment_method.automatically_updated":
			return parsePaymentMethodUpdatedEvent(event);
		default:
			return parseUnhandledEvent(event);
	}
}
