import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import type { StripeEventRepository } from "@/modules/memberships/application/ports/stripe-event-repository";
import {
	createProcessStripeWebhookEvent,
	type ProcessStripeWebhookEventDependencies,
} from "@/modules/memberships/application/use-cases/process-stripe-webhook-event";

const createMockLogger = (): Logger => ({
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
	debug: vi.fn(),
	child: vi.fn().mockReturnThis(),
});

const createMockStripeEventRepository = (): StripeEventRepository =>
	({
		markProcessingIfNotProcessed: vi
			.fn()
			.mockResolvedValue({ outcome: "created" }),
		markProcessed: vi.fn().mockResolvedValue(undefined),
		markError: vi.fn().mockResolvedValue(undefined),
		getByStripeEventId: vi.fn(),
	}) as unknown as StripeEventRepository;

const createMockUseCases = () => ({
	processCheckoutCompleted: vi.fn().mockResolvedValue({ success: true }),
	expireCheckoutSessionInvite: vi.fn().mockResolvedValue({
		outcome: "expired",
		inviteId: "inv_test_123",
		userId: "user_test_123",
	}),
	syncSubscriptionStatus: vi.fn().mockResolvedValue({ updated: true }),
});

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

describe("process stripe webhook event", () => {
	let mockLogger: Logger;
	let mockStripeEventRepository: StripeEventRepository;
	let mockUseCases: ReturnType<typeof createMockUseCases>;
	let dependencies: ProcessStripeWebhookEventDependencies;

	beforeEach(() => {
		vi.resetAllMocks();
		mockLogger = createMockLogger();
		mockStripeEventRepository = createMockStripeEventRepository();
		mockUseCases = createMockUseCases();

		dependencies = {
			stripeEventRepository: mockStripeEventRepository,
			useCases: mockUseCases,
			logger: mockLogger,
		};
	});

	it("returns ok and success notification for a handled checkout event", async () => {
		const processStripeWebhookEvent =
			createProcessStripeWebhookEvent(dependencies);

		const result = await processStripeWebhookEvent({
			event: createStripeEventFixture({
				id: "evt_test123",
				type: "checkout.session.completed",
				dataObject: { id: "cs_test123", mode: "subscription" },
			}),
		});

		expect(result).toEqual({
			ack: "ok",
			notification: {
				title: "Stripe: checkout.session.completed",
				message: JSON.stringify({
					sessionId: "cs_test123",
					mode: "subscription",
				}),
				eventId: "evt_test123",
				eventType: "checkout.session.completed",
			},
		});
		expect(mockUseCases.processCheckoutCompleted).toHaveBeenCalledWith({
			sessionId: "cs_test123",
		});
		expect(mockStripeEventRepository.markProcessed).toHaveBeenCalledWith(
			"evt_test123",
		);
	});

	it("uses checkout result as deferred sync fallback when payload omits subscription", async () => {
		mockUseCases.processCheckoutCompleted.mockResolvedValue({
			success: true,
			stripeSubscriptionId: "sub_from_checkout_123",
		});
		const processStripeWebhookEvent =
			createProcessStripeWebhookEvent(dependencies);

		const result = await processStripeWebhookEvent({
			event: createStripeEventFixture({
				id: "evt_checkout_fallback",
				type: "checkout.session.completed",
				dataObject: { id: "cs_checkout_fallback", mode: "subscription" },
			}),
		});

		expect(result).toEqual({
			ack: "ok",
			notification: {
				title: "Stripe: checkout.session.completed",
				message: JSON.stringify({
					sessionId: "cs_checkout_fallback",
					mode: "subscription",
				}),
				eventId: "evt_checkout_fallback",
				eventType: "checkout.session.completed",
			},
			deferredSync: {
				stripeSubscriptionId: "sub_from_checkout_123",
			},
		});
	});

	it("returns ok without notification for duplicate events", async () => {
		vi.mocked(
			mockStripeEventRepository.markProcessingIfNotProcessed,
		).mockResolvedValue({ outcome: "duplicate", status: "processed" });
		const processStripeWebhookEvent =
			createProcessStripeWebhookEvent(dependencies);

		const result = await processStripeWebhookEvent({
			event: createStripeEventFixture({
				id: "evt_test123",
				type: "checkout.session.completed",
				dataObject: { id: "cs_test123", mode: "subscription" },
			}),
		});

		expect(result).toEqual({ ack: "ok" });
		expect(mockUseCases.processCheckoutCompleted).not.toHaveBeenCalled();
		expect(mockStripeEventRepository.markProcessed).not.toHaveBeenCalled();
	});

	it("returns retry when reservation cannot be persisted", async () => {
		vi.mocked(
			mockStripeEventRepository.markProcessingIfNotProcessed,
		).mockResolvedValue({
			outcome: "error",
			error: new Error("db unavailable"),
		});
		const processStripeWebhookEvent =
			createProcessStripeWebhookEvent(dependencies);

		const result = await processStripeWebhookEvent({
			event: createStripeEventFixture({
				id: "evt_test123",
				type: "checkout.session.completed",
				dataObject: { id: "cs_test123", mode: "subscription" },
			}),
		});

		expect(result).toEqual({ ack: "retry" });
		expect(mockUseCases.processCheckoutCompleted).not.toHaveBeenCalled();
	});

	it("marks unhandled events as terminal and returns ok", async () => {
		const processStripeWebhookEvent =
			createProcessStripeWebhookEvent(dependencies);

		const result = await processStripeWebhookEvent({
			event: createStripeEventFixture({
				id: "evt_test123",
				type: "charge.updated",
				dataObject: { id: "ch_test123" },
			}),
		});

		expect(result).toEqual({ ack: "ok" });
		expect(mockStripeEventRepository.markProcessed).toHaveBeenCalledWith(
			"evt_test123",
		);
		expect(mockStripeEventRepository.markError).not.toHaveBeenCalled();
		expect(mockLogger.error).toHaveBeenCalledWith({
			event: "memberships.stripe_webhook.unhandled_event_type",
			details: { eventId: "evt_test123", eventType: "charge.updated" },
		});
	});

	it("handles customer.subscription.created as a processed sync event", async () => {
		const processStripeWebhookEvent =
			createProcessStripeWebhookEvent(dependencies);

		const result = await processStripeWebhookEvent({
			event: createStripeEventFixture({
				id: "evt_created_123",
				type: "customer.subscription.created",
				dataObject: { id: "sub_created_123" },
			}),
		});

		expect(result).toEqual({
			ack: "ok",
			notification: {
				title: "Stripe: customer.subscription.created",
				message: JSON.stringify({ subscriptionId: "sub_created_123" }),
				eventId: "evt_created_123",
				eventType: "customer.subscription.created",
			},
		});
		expect(mockUseCases.syncSubscriptionStatus).toHaveBeenCalledWith({
			stripeSubscriptionId: "sub_created_123",
		});
		expect(mockStripeEventRepository.markProcessed).toHaveBeenCalledWith(
			"evt_created_123",
		);
		expect(mockStripeEventRepository.markError).not.toHaveBeenCalled();
	});

	it("handles customer.subscription.trial_will_end as a processed sync event", async () => {
		const processStripeWebhookEvent =
			createProcessStripeWebhookEvent(dependencies);

		const result = await processStripeWebhookEvent({
			event: createStripeEventFixture({
				id: "evt_trial_123",
				type: "customer.subscription.trial_will_end",
				dataObject: { id: "sub_trial_123", trial_end: 1_775_808_000 },
			}),
		});

		expect(result).toEqual({
			ack: "ok",
			notification: {
				title: "Stripe: customer.subscription.trial_will_end",
				message: JSON.stringify({
					subscriptionId: "sub_trial_123",
					trialEndsAtEpochSeconds: 1_775_808_000,
				}),
				eventId: "evt_trial_123",
				eventType: "customer.subscription.trial_will_end",
			},
		});
		expect(mockUseCases.syncSubscriptionStatus).toHaveBeenCalledWith({
			stripeSubscriptionId: "sub_trial_123",
		});
		expect(mockStripeEventRepository.markProcessed).toHaveBeenCalledWith(
			"evt_trial_123",
		);
		expect(mockStripeEventRepository.markError).not.toHaveBeenCalled();
	});

	it("returns retry with failure notification for unknown errors", async () => {
		mockUseCases.syncSubscriptionStatus.mockRejectedValue(
			new Error("sync failed"),
		);
		const processStripeWebhookEvent =
			createProcessStripeWebhookEvent(dependencies);

		const result = await processStripeWebhookEvent({
			event: createStripeEventFixture({
				id: "evt_test123",
				type: "customer.subscription.updated",
				dataObject: { id: "sub_test123" },
			}),
		});

		expect(result).toEqual({
			ack: "retry",
			notification: {
				title: "Stripe Webhook Failed",
				message: "customer.subscription.updated: sync failed",
				eventId: "evt_test123",
				eventType: "customer.subscription.updated",
			},
		});
		expect(mockStripeEventRepository.markError).toHaveBeenCalledWith(
			"evt_test123",
			"sync failed",
		);
	});

	it("returns ok for terminal AppError and marks processed", async () => {
		mockUseCases.syncSubscriptionStatus.mockRejectedValue(
			new AppError({
				code: "not_found:subscription",
				message: "Subscription not found",
				category: "not_found",
			}),
		);
		const processStripeWebhookEvent =
			createProcessStripeWebhookEvent(dependencies);

		const result = await processStripeWebhookEvent({
			event: createStripeEventFixture({
				id: "evt_test123",
				type: "customer.subscription.updated",
				dataObject: { id: "sub_test123" },
			}),
		});

		expect(result).toEqual({
			ack: "ok",
			notification: {
				title: "Stripe Webhook Failed",
				message: "customer.subscription.updated: Subscription not found",
				eventId: "evt_test123",
				eventType: "customer.subscription.updated",
			},
		});
		expect(mockStripeEventRepository.markProcessed).toHaveBeenCalledWith(
			"evt_test123",
		);
		expect(mockStripeEventRepository.markError).not.toHaveBeenCalled();
	});

	it("handles customer.subscription.paused as a sync event", async () => {
		const processStripeWebhookEvent =
			createProcessStripeWebhookEvent(dependencies);

		const result = await processStripeWebhookEvent({
			event: createStripeEventFixture({
				id: "evt_sub_paused",
				type: "customer.subscription.paused",
				dataObject: { id: "sub_paused_123" },
			}),
		});

		expect(result).toEqual({
			ack: "ok",
			notification: expect.objectContaining({
				eventType: "customer.subscription.paused",
			}),
		});
		expect(mockUseCases.syncSubscriptionStatus).toHaveBeenCalledWith({
			stripeSubscriptionId: "sub_paused_123",
		});
		expect(mockStripeEventRepository.markProcessed).toHaveBeenCalledWith(
			"evt_sub_paused",
		);
	});

	it("handles customer.subscription.resumed as a sync event", async () => {
		const processStripeWebhookEvent =
			createProcessStripeWebhookEvent(dependencies);

		const result = await processStripeWebhookEvent({
			event: createStripeEventFixture({
				id: "evt_sub_resumed",
				type: "customer.subscription.resumed",
				dataObject: { id: "sub_resumed_123" },
			}),
		});

		expect(result).toEqual({
			ack: "ok",
			notification: expect.objectContaining({
				eventType: "customer.subscription.resumed",
			}),
		});
		expect(mockUseCases.syncSubscriptionStatus).toHaveBeenCalledWith({
			stripeSubscriptionId: "sub_resumed_123",
		});
		expect(mockStripeEventRepository.markProcessed).toHaveBeenCalledWith(
			"evt_sub_resumed",
		);
	});

	it("handles invoice.payment_action_required as a sync event", async () => {
		const processStripeWebhookEvent =
			createProcessStripeWebhookEvent(dependencies);

		const result = await processStripeWebhookEvent({
			event: createStripeEventFixture({
				id: "evt_invoice_action",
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
		});

		expect(result).toEqual({
			ack: "ok",
			notification: expect.objectContaining({
				eventType: "invoice.payment_action_required",
			}),
		});
		expect(mockUseCases.syncSubscriptionStatus).toHaveBeenCalledWith({
			stripeSubscriptionId: "sub_action_123",
		});
		expect(mockStripeEventRepository.markProcessed).toHaveBeenCalledWith(
			"evt_invoice_action",
		);
	});

	it("does not call syncSubscriptionStatus for invoice.finalization_failed with no subscription", async () => {
		const processStripeWebhookEvent =
			createProcessStripeWebhookEvent(dependencies);

		const result = await processStripeWebhookEvent({
			event: createStripeEventFixture({
				id: "evt_invoice_final_failed",
				type: "invoice.finalization_failed",
				dataObject: { id: "in_final_123" },
			}),
		});

		expect(result).toEqual({
			ack: "ok",
			notification: expect.objectContaining({
				eventType: "invoice.finalization_failed",
			}),
		});
		expect(mockUseCases.syncSubscriptionStatus).not.toHaveBeenCalled();
		expect(mockStripeEventRepository.markProcessed).toHaveBeenCalledWith(
			"evt_invoice_final_failed",
		);
	});

	it("handles charge.dispute.created as a logStripeAlert event", async () => {
		const processStripeWebhookEvent =
			createProcessStripeWebhookEvent(dependencies);

		const result = await processStripeWebhookEvent({
			event: createStripeEventFixture({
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
		});

		expect(result.ack).toBe("ok");
		expect(mockUseCases.syncSubscriptionStatus).not.toHaveBeenCalled();
		expect(mockLogger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.stripe_webhook.dispute_created",
				details: expect.objectContaining({
					disputeId: "dp_123",
					chargeId: "ch_123",
					reason: "fraudulent",
				}),
			}),
		);
		expect(mockStripeEventRepository.markProcessed).toHaveBeenCalledWith(
			"evt_dispute_created",
		);
	});

	it("handles charge.dispute.closed as a logStripeAlert event", async () => {
		const processStripeWebhookEvent =
			createProcessStripeWebhookEvent(dependencies);

		const result = await processStripeWebhookEvent({
			event: createStripeEventFixture({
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
		});

		expect(result.ack).toBe("ok");
		expect(mockUseCases.syncSubscriptionStatus).not.toHaveBeenCalled();
		expect(mockLogger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.stripe_webhook.dispute_closed",
				details: expect.objectContaining({
					disputeId: "dp_789",
					status: "won",
				}),
			}),
		);
		expect(mockStripeEventRepository.markProcessed).toHaveBeenCalledWith(
			"evt_dispute_closed",
		);
	});

	it("handles radar.early_fraud_warning.created as a logStripeAlert event", async () => {
		const processStripeWebhookEvent =
			createProcessStripeWebhookEvent(dependencies);

		const result = await processStripeWebhookEvent({
			event: createStripeEventFixture({
				id: "evt_fraud_warning",
				type: "radar.early_fraud_warning.created",
				dataObject: {
					id: "issfr_123",
					charge: "ch_fraud_123",
					fraud_type: "card_never_received",
				},
			}),
		});

		expect(result.ack).toBe("ok");
		expect(mockUseCases.syncSubscriptionStatus).not.toHaveBeenCalled();
		expect(mockLogger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.stripe_webhook.early_fraud_warning",
				details: expect.objectContaining({
					warningId: "issfr_123",
					chargeId: "ch_fraud_123",
					fraudType: "card_never_received",
				}),
			}),
		);
		expect(mockStripeEventRepository.markProcessed).toHaveBeenCalledWith(
			"evt_fraud_warning",
		);
	});

	it("handles review.opened as a logStripeAlert event", async () => {
		const processStripeWebhookEvent =
			createProcessStripeWebhookEvent(dependencies);

		const result = await processStripeWebhookEvent({
			event: createStripeEventFixture({
				id: "evt_review_opened",
				type: "review.opened",
				dataObject: {
					id: "prv_123",
					reason: "rule",
					closed_reason: null,
				},
			}),
		});

		expect(result.ack).toBe("ok");
		expect(mockUseCases.syncSubscriptionStatus).not.toHaveBeenCalled();
		expect(mockLogger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.stripe_webhook.review_opened",
				details: expect.objectContaining({
					reviewId: "prv_123",
					reason: "rule",
				}),
			}),
		);
		expect(mockStripeEventRepository.markProcessed).toHaveBeenCalledWith(
			"evt_review_opened",
		);
	});

	it("handles review.closed as a logStripeAlert event", async () => {
		const processStripeWebhookEvent =
			createProcessStripeWebhookEvent(dependencies);

		const result = await processStripeWebhookEvent({
			event: createStripeEventFixture({
				id: "evt_review_closed",
				type: "review.closed",
				dataObject: {
					id: "prv_456",
					reason: "rule",
					closed_reason: "approved",
				},
			}),
		});

		expect(result.ack).toBe("ok");
		expect(mockUseCases.syncSubscriptionStatus).not.toHaveBeenCalled();
		expect(mockLogger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.stripe_webhook.review_closed",
				details: expect.objectContaining({
					reviewId: "prv_456",
					closedReason: "approved",
				}),
			}),
		);
		expect(mockStripeEventRepository.markProcessed).toHaveBeenCalledWith(
			"evt_review_closed",
		);
	});

	it("handles invoice.upcoming as a logStripeAlert event", async () => {
		const processStripeWebhookEvent =
			createProcessStripeWebhookEvent(dependencies);

		const result = await processStripeWebhookEvent({
			event: createStripeEventFixture({
				id: "evt_invoice_upcoming",
				type: "invoice.upcoming",
				dataObject: {
					customer: "cus_upcoming_123",
				},
			}),
		});

		expect(result.ack).toBe("ok");
		expect(mockUseCases.syncSubscriptionStatus).not.toHaveBeenCalled();
		expect(mockLogger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.stripe_webhook.invoice_upcoming",
				details: expect.objectContaining({
					customerId: "cus_upcoming_123",
				}),
			}),
		);
		expect(mockStripeEventRepository.markProcessed).toHaveBeenCalledWith(
			"evt_invoice_upcoming",
		);
	});

	it("handles payment_method.automatically_updated as a logStripeAlert event", async () => {
		const processStripeWebhookEvent =
			createProcessStripeWebhookEvent(dependencies);

		const result = await processStripeWebhookEvent({
			event: createStripeEventFixture({
				id: "evt_pm_updated",
				type: "payment_method.automatically_updated",
				dataObject: {
					id: "pm_123",
					type: "card",
					customer: "cus_pm_123",
				},
			}),
		});

		expect(result.ack).toBe("ok");
		expect(mockUseCases.syncSubscriptionStatus).not.toHaveBeenCalled();
		expect(mockLogger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.stripe_webhook.payment_method_updated",
				details: expect.objectContaining({
					paymentMethodId: "pm_123",
					type: "card",
					customerId: "cus_pm_123",
				}),
			}),
		);
		expect(mockStripeEventRepository.markProcessed).toHaveBeenCalledWith(
			"evt_pm_updated",
		);
	});

	it("does not set priority on notification for normal events", async () => {
		const processStripeWebhookEvent =
			createProcessStripeWebhookEvent(dependencies);

		const result = await processStripeWebhookEvent({
			event: createStripeEventFixture({
				id: "evt_normal_prio",
				type: "customer.subscription.created",
				dataObject: { id: "sub_normal_prio" },
			}),
		});

		expect(result.ack).toBe("ok");
		if (result.ack === "ok") {
			expect(result.notification?.priority).toBeUndefined();
		}
	});

	it("returns retry for retryable checkout completion failure reasons", async () => {
		mockUseCases.processCheckoutCompleted.mockResolvedValue({
			success: false,
			reason: "session_not_complete",
		});
		const processStripeWebhookEvent =
			createProcessStripeWebhookEvent(dependencies);

		const result = await processStripeWebhookEvent({
			event: createStripeEventFixture({
				id: "evt_test123",
				type: "checkout.session.completed",
				dataObject: { id: "cs_test123", mode: "subscription" },
			}),
		});

		expect(result).toEqual({
			ack: "retry",
			notification: {
				title: "Stripe Webhook Failed",
				message:
					"checkout.session.completed: Stripe checkout completed event should be retried.",
				eventId: "evt_test123",
				eventType: "checkout.session.completed",
			},
		});
		expect(mockStripeEventRepository.markError).toHaveBeenCalledWith(
			"evt_test123",
			"Stripe checkout completed event should be retried.",
		);
	});
});
