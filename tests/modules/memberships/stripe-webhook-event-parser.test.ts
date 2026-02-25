import type Stripe from "stripe";
import { describe, expect, it } from "vitest";
import {
	parseStripeEventForDispatch,
	resolveInvoiceSubscriptionId,
} from "@/modules/memberships/transport/http/stripe-webhook-event-parser";

function createStripeEventFixture(params: {
	id: string;
	type: Stripe.Event.Type;
	dataObject: Record<string, unknown>;
}): Stripe.Event {
	return {
		id: params.id,
		object: "event",
		api_version: "2025-10-29.clover",
		created: 1_763_413_200,
		data: {
			object: params.dataObject as Stripe.Event.Data.Object,
		},
		livemode: false,
		pending_webhooks: 1,
		request: {
			id: null,
			idempotency_key: null,
		},
		type: params.type,
	};
}

describe("stripe webhook event parser", () => {
	it("parses handled checkout completed events", () => {
		const parsed = parseStripeEventForDispatch(
			createStripeEventFixture({
				id: "evt_checkout_completed",
				type: "checkout.session.completed",
				dataObject: {
					id: "cs_123",
					mode: "subscription",
				},
			}),
		);

		expect(parsed).toEqual({
			kind: "handled",
			eventType: "checkout.session.completed",
			dispatchHandler: "processCheckoutCompleted",
			safePayload: { sessionId: "cs_123", mode: "subscription" },
			data: {
				id: "cs_123",
				mode: "subscription",
			},
		});
	});

	it("maps handled events directly from Stripe types without schema validation", () => {
		const parsed = parseStripeEventForDispatch(
			createStripeEventFixture({
				id: "evt_checkout_completed_invalid",
				type: "checkout.session.completed",
				dataObject: { id: "cs_123" },
			}),
		);

		expect(parsed).toEqual({
			kind: "handled",
			eventType: "checkout.session.completed",
			dispatchHandler: "processCheckoutCompleted",
			safePayload: {
				sessionId: "cs_123",
				mode: undefined,
			},
			data: { id: "cs_123" },
		});
	});

	it("parses customer.subscription.created as handled", () => {
		const parsed = parseStripeEventForDispatch(
			createStripeEventFixture({
				id: "evt_subscription_created",
				type: "customer.subscription.created",
				dataObject: { id: "sub_created_123" },
			}),
		);

		expect(parsed).toEqual({
			kind: "handled",
			eventType: "customer.subscription.created",
			dispatchHandler: "syncSubscriptionStatus",
			safePayload: { subscriptionId: "sub_created_123" },
			data: { id: "sub_created_123" },
		});
	});

	it("parses customer.subscription.trial_will_end as handled with trial end timestamp", () => {
		const parsed = parseStripeEventForDispatch(
			createStripeEventFixture({
				id: "evt_trial_will_end",
				type: "customer.subscription.trial_will_end",
				dataObject: {
					id: "sub_trial_123",
					trial_end: 1_775_808_000,
				},
			}),
		);

		expect(parsed).toEqual({
			kind: "handled",
			eventType: "customer.subscription.trial_will_end",
			dispatchHandler: "syncSubscriptionStatus",
			safePayload: {
				subscriptionId: "sub_trial_123",
				trialEndsAtEpochSeconds: 1_775_808_000,
			},
			data: {
				id: "sub_trial_123",
				trial_end: 1_775_808_000,
			},
		});
	});

	it("parses trial_will_end with undefined trial end timestamp when absent", () => {
		const parsed = parseStripeEventForDispatch(
			createStripeEventFixture({
				id: "evt_trial_will_end_missing",
				type: "customer.subscription.trial_will_end",
				dataObject: { id: "sub_trial_123", trial_end: null },
			}),
		);

		expect(parsed).toEqual({
			kind: "handled",
			eventType: "customer.subscription.trial_will_end",
			dispatchHandler: "syncSubscriptionStatus",
			safePayload: {
				subscriptionId: "sub_trial_123",
				trialEndsAtEpochSeconds: undefined,
			},
			data: { id: "sub_trial_123", trial_end: null },
		});
	});

	it("resolves invoice subscription from parent.subscription_details", () => {
		expect(
			resolveInvoiceSubscriptionId({
				id: "in_1",
				parent: {
					subscription_details: {
						subscription: "sub_string",
					},
				},
			}),
		).toBe("sub_string");

		expect(
			resolveInvoiceSubscriptionId({
				id: "in_2",
				parent: {
					subscription_details: {
						subscription: { id: "sub_nested" },
					},
				},
			}),
		).toBe("sub_nested");
	});

	it("returns undefined when parent.subscription_details is absent", () => {
		expect(
			resolveInvoiceSubscriptionId({
				id: "in_3",
			}),
		).toBeUndefined();
	});

	it("includes resolved subscription id in parsed invoice events", () => {
		const parsed = parseStripeEventForDispatch(
			createStripeEventFixture({
				id: "evt_invoice_paid",
				type: "invoice.paid",
				dataObject: {
					id: "in_123",
					parent: {
						subscription_details: {
							subscription: { id: "sub_123" },
						},
					},
				},
			}),
		);

		expect(parsed).toEqual({
			kind: "handled",
			eventType: "invoice.paid",
			dispatchHandler: "syncSubscriptionStatus",
			safePayload: {
				invoiceId: "in_123",
				subscriptionId: "sub_123",
			},
			data: {
				id: "in_123",
				parent: {
					subscription_details: {
						subscription: { id: "sub_123" },
					},
				},
			},
		});
	});

	it("parses customer.subscription.paused as handled with syncSubscriptionStatus", () => {
		const parsed = parseStripeEventForDispatch(
			createStripeEventFixture({
				id: "evt_sub_paused",
				type: "customer.subscription.paused",
				dataObject: { id: "sub_paused_123" },
			}),
		);

		expect(parsed).toEqual({
			kind: "handled",
			eventType: "customer.subscription.paused",
			dispatchHandler: "syncSubscriptionStatus",
			safePayload: { subscriptionId: "sub_paused_123" },
			data: { id: "sub_paused_123" },
		});
	});

	it("parses customer.subscription.resumed as handled with syncSubscriptionStatus", () => {
		const parsed = parseStripeEventForDispatch(
			createStripeEventFixture({
				id: "evt_sub_resumed",
				type: "customer.subscription.resumed",
				dataObject: { id: "sub_resumed_123" },
			}),
		);

		expect(parsed).toEqual({
			kind: "handled",
			eventType: "customer.subscription.resumed",
			dispatchHandler: "syncSubscriptionStatus",
			safePayload: { subscriptionId: "sub_resumed_123" },
			data: { id: "sub_resumed_123" },
		});
	});

	it("parses invoice.payment_action_required as handled with syncSubscriptionStatus", () => {
		const parsed = parseStripeEventForDispatch(
			createStripeEventFixture({
				id: "evt_invoice_action_required",
				type: "invoice.payment_action_required",
				dataObject: {
					id: "in_action_123",
					parent: {
						subscription_details: {
							subscription: "sub_action_123",
						},
					},
				},
			}),
		);

		expect(parsed).toEqual({
			kind: "handled",
			eventType: "invoice.payment_action_required",
			dispatchHandler: "syncSubscriptionStatus",
			safePayload: {
				invoiceId: "in_action_123",
				subscriptionId: "sub_action_123",
			},
			data: {
				id: "in_action_123",
				parent: {
					subscription_details: {
						subscription: "sub_action_123",
					},
				},
			},
		});
	});

	it("parses invoice.finalization_failed with no subscription as handled", () => {
		const parsed = parseStripeEventForDispatch(
			createStripeEventFixture({
				id: "evt_invoice_final_failed",
				type: "invoice.finalization_failed",
				dataObject: { id: "in_final_123" },
			}),
		);

		expect(parsed).toEqual({
			kind: "handled",
			eventType: "invoice.finalization_failed",
			dispatchHandler: "syncSubscriptionStatus",
			safePayload: {
				invoiceId: "in_final_123",
				subscriptionId: undefined,
			},
			data: { id: "in_final_123" },
		});
	});

	it("parses charge.dispute.created with string charge ref as handled alert", () => {
		const parsed = parseStripeEventForDispatch(
			createStripeEventFixture({
				id: "evt_dispute_created",
				type: "charge.dispute.created",
				dataObject: {
					id: "dp_123",
					charge: "ch_123",
					reason: "fraudulent",
					amount: 5000,
					currency: "usd",
					status: "needs_response",
				},
			}),
		);

		expect(parsed).toEqual({
			kind: "handled",
			eventType: "charge.dispute.created",
			dispatchHandler: "logStripeAlert",
			safePayload: {
				objectId: "dp_123",
				disputeId: "dp_123",
				chargeId: "ch_123",
				reason: "fraudulent",
				amount: 5000,
				currency: "usd",
				status: "needs_response",
			},
			data: expect.objectContaining({ id: "dp_123" }),
		});
	});

	it("parses charge.dispute.created with expanded charge object as handled alert", () => {
		const parsed = parseStripeEventForDispatch(
			createStripeEventFixture({
				id: "evt_dispute_created_expanded",
				type: "charge.dispute.created",
				dataObject: {
					id: "dp_456",
					charge: { id: "ch_456", object: "charge" },
					reason: "general",
					amount: 2000,
					currency: "eur",
					status: "under_review",
				},
			}),
		);

		expect(parsed).toEqual({
			kind: "handled",
			eventType: "charge.dispute.created",
			dispatchHandler: "logStripeAlert",
			safePayload: {
				objectId: "dp_456",
				disputeId: "dp_456",
				chargeId: "ch_456",
				reason: "general",
				amount: 2000,
				currency: "eur",
				status: "under_review",
			},
			data: expect.objectContaining({ id: "dp_456" }),
		});
	});

	it("parses charge.dispute.closed as handled alert", () => {
		const parsed = parseStripeEventForDispatch(
			createStripeEventFixture({
				id: "evt_dispute_closed",
				type: "charge.dispute.closed",
				dataObject: {
					id: "dp_789",
					charge: "ch_789",
					reason: "fraudulent",
					amount: 1000,
					currency: "usd",
					status: "won",
				},
			}),
		);

		expect(parsed).toEqual({
			kind: "handled",
			eventType: "charge.dispute.closed",
			dispatchHandler: "logStripeAlert",
			safePayload: {
				objectId: "dp_789",
				disputeId: "dp_789",
				chargeId: "ch_789",
				reason: "fraudulent",
				amount: 1000,
				currency: "usd",
				status: "won",
			},
			data: expect.objectContaining({ id: "dp_789" }),
		});
	});

	it("parses radar.early_fraud_warning.created as handled alert", () => {
		const parsed = parseStripeEventForDispatch(
			createStripeEventFixture({
				id: "evt_fraud_warning",
				type: "radar.early_fraud_warning.created",
				dataObject: {
					id: "issfr_123",
					charge: "ch_fraud_123",
					fraud_type: "card_never_received",
				},
			}),
		);

		expect(parsed).toEqual({
			kind: "handled",
			eventType: "radar.early_fraud_warning.created",
			dispatchHandler: "logStripeAlert",
			safePayload: {
				objectId: "issfr_123",
				warningId: "issfr_123",
				chargeId: "ch_fraud_123",
				fraudType: "card_never_received",
			},
			data: expect.objectContaining({ id: "issfr_123" }),
		});
	});

	it("parses review.opened as handled alert with undefined closedReason", () => {
		const parsed = parseStripeEventForDispatch(
			createStripeEventFixture({
				id: "evt_review_opened",
				type: "review.opened",
				dataObject: {
					id: "prv_123",
					reason: "rule",
					closed_reason: null,
				},
			}),
		);

		expect(parsed).toEqual({
			kind: "handled",
			eventType: "review.opened",
			dispatchHandler: "logStripeAlert",
			safePayload: {
				objectId: "prv_123",
				reviewId: "prv_123",
				reason: "rule",
				closedReason: undefined,
			},
			data: expect.objectContaining({ id: "prv_123" }),
		});
	});

	it("parses review.closed as handled alert with closedReason", () => {
		const parsed = parseStripeEventForDispatch(
			createStripeEventFixture({
				id: "evt_review_closed",
				type: "review.closed",
				dataObject: {
					id: "prv_456",
					reason: "rule",
					closed_reason: "approved",
				},
			}),
		);

		expect(parsed).toEqual({
			kind: "handled",
			eventType: "review.closed",
			dispatchHandler: "logStripeAlert",
			safePayload: {
				objectId: "prv_456",
				reviewId: "prv_456",
				reason: "rule",
				closedReason: "approved",
			},
			data: expect.objectContaining({ id: "prv_456" }),
		});
	});

	it("parses invoice.upcoming as handled alert using customerId as objectId", () => {
		const parsed = parseStripeEventForDispatch(
			createStripeEventFixture({
				id: "evt_invoice_upcoming",
				type: "invoice.upcoming",
				dataObject: {
					customer: "cus_upcoming_123",
					parent: {
						subscription_details: {
							subscription: "sub_upcoming_123",
						},
					},
				},
			}),
		);

		expect(parsed).toEqual({
			kind: "handled",
			eventType: "invoice.upcoming",
			dispatchHandler: "logStripeAlert",
			safePayload: {
				objectId: "cus_upcoming_123",
				customerId: "cus_upcoming_123",
				subscriptionId: "sub_upcoming_123",
			},
			data: expect.objectContaining({ customer: "cus_upcoming_123" }),
		});
	});

	it("parses payment_method.automatically_updated as handled alert", () => {
		const parsed = parseStripeEventForDispatch(
			createStripeEventFixture({
				id: "evt_pm_updated",
				type: "payment_method.automatically_updated",
				dataObject: {
					id: "pm_123",
					type: "card",
					customer: "cus_pm_123",
				},
			}),
		);

		expect(parsed).toEqual({
			kind: "handled",
			eventType: "payment_method.automatically_updated",
			dispatchHandler: "logStripeAlert",
			safePayload: {
				objectId: "pm_123",
				paymentMethodId: "pm_123",
				type: "card",
				customerId: "cus_pm_123",
			},
			data: expect.objectContaining({ id: "pm_123" }),
		});
	});

	it("parses unknown event types as unhandled", () => {
		const parsedWithObjectId = parseStripeEventForDispatch(
			createStripeEventFixture({
				id: "evt_charge_updated",
				type: "charge.updated",
				dataObject: { id: "ch_123" },
			}),
		);
		expect(parsedWithObjectId).toEqual({
			kind: "unhandled",
			eventType: "charge.updated",
			dispatchHandler: "unhandled",
			safePayload: { objectId: "ch_123" },
		});

		const parsedWithoutObjectId = parseStripeEventForDispatch(
			createStripeEventFixture({
				id: "evt_charge_updated_without_object_id",
				type: "charge.updated",
				dataObject: {},
			}),
		);
		expect(parsedWithoutObjectId).toEqual({
			kind: "unhandled",
			eventType: "charge.updated",
			dispatchHandler: "unhandled",
			safePayload: { eventType: "charge.updated" },
		});
	});
});
