import type Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import type { StripeEventRepository } from "@/modules/memberships/application/ports/stripe-event-repository";
import type { StripeGateway } from "@/modules/memberships/application/ports/stripe-gateway";
import {
	createStripeWebhookHandler,
	type StripeWebhookHandlerDependencies,
} from "@/modules/memberships/transport/http/stripe-webhook-handler";
import type { NotificationGateway } from "@/modules/notifications";

const createMockLogger = (): Logger => ({
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
	debug: vi.fn(),
	child: vi.fn().mockReturnThis(),
});

function createStripeEventFixture(params: {
	eventId: string;
	eventType: string;
	data: Record<string, unknown>;
}): Stripe.Event {
	return {
		id: params.eventId,
		object: "event",
		api_version: "2025-10-29.clover",
		created: 1_763_413_200,
		data: {
			object: params.data as Stripe.Event.Data.Object,
		},
		livemode: false,
		pending_webhooks: 1,
		request: {
			id: null,
			idempotency_key: null,
		},
		type: params.eventType as Stripe.Event.Type,
	};
}

function createVerifyWebhookResult(params: {
	eventId: string;
	eventType: string;
	data: Record<string, unknown>;
}): ReturnType<StripeGateway["verifyWebhookSignature"]> {
	return {
		event: createStripeEventFixture(params),
	};
}

const createMockStripeGateway = (): StripeGateway =>
	({
		verifyWebhookSignature: vi.fn().mockReturnValue(
			createVerifyWebhookResult({
				eventId: "evt_test123",
				eventType: "checkout.session.completed",
				data: { id: "cs_test123", mode: "subscription" },
			}),
		),
		createCheckoutSession: vi.fn(),
		getCheckoutSession: vi.fn(),
		getSubscription: vi.fn(),
		getInvoice: vi.fn(),
		expireCheckoutSession: vi.fn(),
	}) as unknown as StripeGateway;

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
	syncSubscriptionStatus: vi.fn().mockResolvedValue(undefined),
	validateInvite: vi.fn(),
	createCheckoutSession: vi.fn(),
	getWelcomePageData: vi.fn(),
	createInvite: vi.fn(),
	listInvites: vi.fn(),
	revokeInvite: vi.fn(),
	listSubscriptions: vi.fn(),
});

const createMockNotificationGateway = (): NotificationGateway => ({
	sendAdminAlert: vi.fn().mockResolvedValue(undefined),
});

describe("stripe-webhook-handler", () => {
	let mockLogger: Logger;
	let mockStripeGateway: StripeGateway;
	let mockStripeEventRepository: StripeEventRepository;
	let mockUseCases: ReturnType<typeof createMockUseCases>;
	let mockNotificationGateway: NotificationGateway;
	let dependencies: StripeWebhookHandlerDependencies;

	beforeEach(() => {
		vi.resetAllMocks();
		mockLogger = createMockLogger();
		mockStripeGateway = createMockStripeGateway();
		mockStripeEventRepository = createMockStripeEventRepository();
		mockUseCases = createMockUseCases();
		mockNotificationGateway = createMockNotificationGateway();

		dependencies = {
			stripeGateway: mockStripeGateway,
			stripeEventRepository: mockStripeEventRepository,
			useCases: mockUseCases,
			notificationGateway: mockNotificationGateway,
			logger: mockLogger,
		};
	});

	const createParams = () => {
		const backgroundTasks: Promise<unknown>[] = [];
		return {
			rawBody: "test-body",
			signature: "test-signature",
			runInBackground: vi.fn((fn: () => Promise<unknown>) => {
				backgroundTasks.push(fn());
			}),
			defer: vi.fn((fn: () => void) => fn()),
			flushBackground: () => Promise.all(backgroundTasks),
		};
	};

	describe("markProcessingIfNotProcessed error handling", () => {
		it("returns 503 when markProcessingIfNotProcessed fails", async () => {
			const dbError = new Error("Database connection failed");
			vi.mocked(
				mockStripeEventRepository.markProcessingIfNotProcessed,
			).mockResolvedValue({
				outcome: "error",
				error: dbError,
			});

			const handler = createStripeWebhookHandler(dependencies);
			const response = await handler(createParams());

			expect(response.status).toBe(503);
			expect(await response.text()).toBe("Service Unavailable");
			expect(mockLogger.error).toHaveBeenCalledWith({
				event: "memberships.stripe_webhook.mark_processing_failed",
				error: "Database connection failed",
				details: {
					eventId: "evt_test123",
					eventType: "checkout.session.completed",
				},
			});
		});

		it("returns 200 when markProcessingIfNotProcessed succeeds with created outcome", async () => {
			vi.mocked(
				mockStripeEventRepository.markProcessingIfNotProcessed,
			).mockResolvedValue({ outcome: "created" });

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			const response = await handler(params);
			await params.flushBackground();

			expect(response.status).toBe(200);
		});

		it("returns 200 when markProcessingIfNotProcessed returns duplicate", async () => {
			vi.mocked(
				mockStripeEventRepository.markProcessingIfNotProcessed,
			).mockResolvedValue({ outcome: "duplicate", status: "processed" });

			const handler = createStripeWebhookHandler(dependencies);
			const response = await handler(createParams());

			expect(response.status).toBe(200);
			expect(mockLogger.info).toHaveBeenCalledWith({
				event: "memberships.stripe_webhook.duplicate_skipped",
				details: {
					eventId: "evt_test123",
					eventType: "checkout.session.completed",
					status: "processed",
				},
			});
		});
	});

	describe("signature verification", () => {
		it("returns 400 when signature verification fails", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockImplementation(
				() => {
					throw new Error("Invalid signature");
				},
			);

			const handler = createStripeWebhookHandler(dependencies);
			const response = await handler(createParams());

			expect(response.status).toBe(400);
			expect(await response.text()).toBe("Invalid signature");
		});

		it("handles non-Error thrown during verification", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockImplementation(
				() => {
					throw "raw string error";
				},
			);

			const handler = createStripeWebhookHandler(dependencies);
			const response = await handler(createParams());

			expect(response.status).toBe(400);
			expect(mockLogger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "memberships.stripe_webhook.signature_verification_failed",
					error: "raw string error",
				}),
			);
		});
	});

	describe("unhandled event types", () => {
		it("returns 200 and marks as processed for unhandled event types", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "unknown.event.type",
					data: {},
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const response = await handler(createParams());

			expect(response.status).toBe(200);
			expect(mockStripeEventRepository.markProcessed).toHaveBeenCalled();
			expect(mockLogger.error).toHaveBeenCalledWith({
				event: "memberships.stripe_webhook.unhandled_event_type",
				details: { eventId: "evt_test123", eventType: "unknown.event.type" },
			});
			expect(mockLogger.info).toHaveBeenCalledWith({
				event: "memberships.stripe_webhook.dispatch",
				details: {
					eventId: "evt_test123",
					eventType: "unknown.event.type",
					handler: "unhandled",
					objectId: undefined,
				},
			});
		});
	});

	describe("event payload parsing", () => {
		it("defers subscription sync in background for checkout completion with subscription", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "checkout.session.completed",
					data: {
						id: "cs_test123",
						mode: "subscription",
						subscription: "sub_test456",
					},
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			const response = await handler(params);
			await params.flushBackground();

			expect(response.status).toBe(200);
			expect(params.defer).toHaveBeenCalled();
			expect(params.runInBackground).toHaveBeenCalled();
			expect(mockUseCases.syncSubscriptionStatus).toHaveBeenCalledWith({
				stripeSubscriptionId: "sub_test456",
			});
		});

		it("defers subscription sync from checkout result when payload omits subscription", async () => {
			mockUseCases.processCheckoutCompleted.mockResolvedValue({
				success: true,
				stripeSubscriptionId: "sub_from_checkout_123",
			});
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_checkout_fallback",
					eventType: "checkout.session.completed",
					data: { id: "cs_checkout_fallback", mode: "subscription" },
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			const response = await handler(params);
			await params.flushBackground();

			expect(response.status).toBe(200);
			expect(params.defer).toHaveBeenCalled();
			expect(params.runInBackground).toHaveBeenCalled();
			expect(mockUseCases.syncSubscriptionStatus).toHaveBeenCalledWith({
				stripeSubscriptionId: "sub_from_checkout_123",
			});
		});

		it("processes checkout session subscription events", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "checkout.session.completed",
					data: { id: "cs_test123", mode: "subscription" },
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			await handler(params);
			await params.flushBackground();

			expect(mockUseCases.processCheckoutCompleted).toHaveBeenCalledWith({
				sessionId: "cs_test123",
			});
			expect(mockLogger.info).toHaveBeenCalledWith({
				event: "memberships.stripe_webhook.dispatch",
				details: {
					eventId: "evt_test123",
					eventType: "checkout.session.completed",
					handler: "processCheckoutCompleted",
					objectId: "cs_test123",
				},
			});
		});

		it("processes checkout.session.expired events", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_expired_123",
					eventType: "checkout.session.expired",
					data: {
						id: "cs_expired_123",
						mode: "subscription",
						metadata: { inviteToken: `token_${"a".repeat(32)}` },
					},
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			await handler(params);
			await params.flushBackground();

			expect(mockUseCases.expireCheckoutSessionInvite).toHaveBeenCalledWith({
				sessionId: "cs_expired_123",
				inviteToken: `token_${"a".repeat(32)}`,
			});
			expect(mockLogger.info).toHaveBeenCalledWith({
				event: "memberships.stripe_webhook.dispatch",
				details: {
					eventId: "evt_expired_123",
					eventType: "checkout.session.expired",
					handler: "expireCheckoutSessionInvite",
					objectId: "cs_expired_123",
				},
			});
		});

		it("skips checkout.session.expired when invite token is missing", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_expired_123",
					eventType: "checkout.session.expired",
					data: { id: "cs_expired_123", mode: "subscription", metadata: {} },
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			await handler(params);
			await params.flushBackground();

			expect(mockUseCases.expireCheckoutSessionInvite).not.toHaveBeenCalled();
			expect(mockLogger.info).toHaveBeenCalledWith({
				event:
					"memberships.stripe_webhook.checkout_expired_missing_invite_token",
				details: { sessionId: "cs_expired_123" },
			});
		});

		it("skips checkout.session.expired with invalid invite token", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_expired_123",
					eventType: "checkout.session.expired",
					data: {
						id: "cs_expired_123",
						mode: "subscription",
						metadata: { inviteToken: "too-short" },
					},
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			await handler(params);
			await params.flushBackground();

			expect(mockUseCases.expireCheckoutSessionInvite).not.toHaveBeenCalled();
			expect(mockLogger.warn).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "memberships.stripe_webhook.checkout_expired_invalid_token",
				}),
			);
		});

		it("skips non-subscription checkout sessions", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "checkout.session.completed",
					data: { id: "cs_test123", mode: "payment" },
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			await handler(params);
			await params.flushBackground();

			expect(mockUseCases.processCheckoutCompleted).not.toHaveBeenCalled();
			expect(mockLogger.info).toHaveBeenCalledWith({
				event: "memberships.stripe_webhook.skipped_non_subscription",
				details: { sessionId: "cs_test123", mode: "payment" },
			});
		});

		it("syncs subscription status for subscription updates", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "customer.subscription.updated",
					data: { id: "sub_test123" },
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			await handler(params);
			await params.flushBackground();

			expect(mockUseCases.syncSubscriptionStatus).toHaveBeenCalledWith({
				stripeSubscriptionId: "sub_test123",
			});
		});

		it("syncs subscription status for subscription creations", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_created_123",
					eventType: "customer.subscription.created",
					data: { id: "sub_created_123" },
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			await handler(params);
			await params.flushBackground();

			expect(mockUseCases.syncSubscriptionStatus).toHaveBeenCalledWith({
				stripeSubscriptionId: "sub_created_123",
			});
			expect(mockLogger.info).toHaveBeenCalledWith({
				event: "memberships.stripe_webhook.dispatch",
				details: {
					eventId: "evt_created_123",
					eventType: "customer.subscription.created",
					handler: "syncSubscriptionStatus",
					objectId: "sub_created_123",
				},
			});
			expect(mockLogger.error).not.toHaveBeenCalledWith(
				expect.objectContaining({
					event: "memberships.stripe_webhook.unhandled_event_type",
				}),
			);
		});

		it("syncs subscription status for trial-will-end events", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_trial_123",
					eventType: "customer.subscription.trial_will_end",
					data: { id: "sub_trial_123", trial_end: 1_775_808_000 },
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			await handler(params);
			await params.flushBackground();

			expect(mockUseCases.syncSubscriptionStatus).toHaveBeenCalledWith({
				stripeSubscriptionId: "sub_trial_123",
			});
			expect(mockLogger.info).toHaveBeenCalledWith({
				event: "memberships.stripe_webhook.dispatch",
				details: {
					eventId: "evt_trial_123",
					eventType: "customer.subscription.trial_will_end",
					handler: "syncSubscriptionStatus",
					objectId: "sub_trial_123",
				},
			});
			expect(mockLogger.error).not.toHaveBeenCalledWith(
				expect.objectContaining({
					event: "memberships.stripe_webhook.unhandled_event_type",
				}),
			);
		});

		it("syncs subscription status for subscription deletions", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "customer.subscription.deleted",
					data: { id: "sub_test456" },
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			const response = await handler(params);
			await params.flushBackground();

			expect(response.status).toBe(200);
			expect(mockUseCases.syncSubscriptionStatus).toHaveBeenCalledWith({
				stripeSubscriptionId: "sub_test456",
			});
		});

		it("syncs subscription status for invoice events with nested subscription data", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "invoice.paid",
					data: {
						id: "in_test123",
						parent: {
							subscription_details: {
								subscription: "sub_test123",
							},
						},
					},
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			await handler(params);
			await params.flushBackground();

			expect(mockUseCases.syncSubscriptionStatus).toHaveBeenCalledWith({
				stripeSubscriptionId: "sub_test123",
			});
		});

		it("syncs invoice with direct string subscription field", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "invoice.paid",
					data: {
						id: "in_test123",
						subscription: "sub_direct",
					},
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			const response = await handler(params);
			await params.flushBackground();

			expect(response.status).toBe(200);
			expect(mockUseCases.syncSubscriptionStatus).toHaveBeenCalledWith({
				stripeSubscriptionId: "sub_direct",
			});
		});

		it("syncs invoice with subscription as expanded object", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "invoice.paid",
					data: {
						id: "in_test123",
						subscription: { id: "sub_expanded" },
					},
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			const response = await handler(params);
			await params.flushBackground();

			expect(response.status).toBe(200);
			expect(mockUseCases.syncSubscriptionStatus).toHaveBeenCalledWith({
				stripeSubscriptionId: "sub_expanded",
			});
		});

		it("syncs invoice with nested subscription as expanded object", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "invoice.payment_failed",
					data: {
						id: "in_test123",
						parent: {
							subscription_details: {
								subscription: { id: "sub_nested_obj" },
							},
						},
					},
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			const response = await handler(params);
			await params.flushBackground();

			expect(response.status).toBe(200);
			expect(mockUseCases.syncSubscriptionStatus).toHaveBeenCalledWith({
				stripeSubscriptionId: "sub_nested_obj",
			});
		});

		it("syncs subscription for invoice.payment_failed events", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "invoice.payment_failed",
					data: {
						id: "in_test123",
						subscription: "sub_failed",
					},
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			const response = await handler(params);
			await params.flushBackground();

			expect(response.status).toBe(200);
			expect(mockUseCases.syncSubscriptionStatus).toHaveBeenCalledWith({
				stripeSubscriptionId: "sub_failed",
			});
		});

		it("returns 200 for invoice with null subscription (one-off invoice)", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "invoice.paid",
					data: { id: "in_test123", subscription: null },
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			const response = await handler(params);
			await params.flushBackground();

			expect(response.status).toBe(200);
			expect(mockUseCases.syncSubscriptionStatus).not.toHaveBeenCalled();
			expect(mockLogger.info).toHaveBeenCalledWith({
				event: "memberships.stripe_webhook.invoice_no_subscription",
			});
		});

		it("returns 200 for invoice with no subscription field at all", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "invoice.payment_failed",
					data: { id: "in_test123" },
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			const response = await handler(params);
			await params.flushBackground();

			expect(response.status).toBe(200);
			expect(mockUseCases.syncSubscriptionStatus).not.toHaveBeenCalled();
			expect(mockLogger.info).toHaveBeenCalledWith({
				event: "memberships.stripe_webhook.invoice_no_subscription",
			});
		});

		it("logs non-retryable checkout failures and marks event as processed", async () => {
			mockUseCases.processCheckoutCompleted.mockResolvedValue({
				success: false,
				reason: "missing_metadata",
			});

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			const response = await handler(params);
			await params.flushBackground();

			expect(response.status).toBe(200);
			expect(mockStripeEventRepository.markProcessed).toHaveBeenCalledWith(
				"evt_test123",
			);
			expect(mockStripeEventRepository.markError).not.toHaveBeenCalled();
			expect(mockLogger.warn).toHaveBeenCalledWith({
				event: "memberships.stripe_webhook.checkout_processing_failed",
				details: {
					sessionId: "cs_test123",
					reason: "missing_metadata",
					retryable: false,
				},
			});
		});

		it("returns 503 for retryable checkout failures so Stripe retries delivery", async () => {
			mockUseCases.processCheckoutCompleted.mockResolvedValue({
				success: false,
				reason: "session_not_complete",
			});

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			const response = await handler(params);
			await params.flushBackground();

			expect(response.status).toBe(503);
			expect(mockStripeEventRepository.markError).toHaveBeenCalledWith(
				"evt_test123",
				"Stripe checkout completed event should be retried.",
			);
			expect(mockStripeEventRepository.markProcessed).not.toHaveBeenCalled();
			expect(mockLogger.warn).toHaveBeenCalledWith({
				event: "memberships.stripe_webhook.checkout_processing_failed",
				details: {
					sessionId: "cs_test123",
					reason: "session_not_complete",
					retryable: true,
				},
			});
		});
	});

	describe("retry handling", () => {
		it("logs and continues processing on retry outcome", async () => {
			vi.mocked(
				mockStripeEventRepository.markProcessingIfNotProcessed,
			).mockResolvedValue({ outcome: "retry" });

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			const response = await handler(params);
			await params.flushBackground();

			expect(response.status).toBe(200);
			expect(mockLogger.info).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "memberships.stripe_webhook.retrying_failed_event",
				}),
			);
			expect(mockUseCases.processCheckoutCompleted).toHaveBeenCalled();
		});
	});

	describe("background processing", () => {
		it("defers non-critical notification side effects", async () => {
			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			const response = await handler(params);

			expect(response.status).toBe(200);
			expect(params.defer).toHaveBeenCalledTimes(1);
			expect(params.runInBackground).toHaveBeenCalledTimes(1);
		});
	});

	describe("handler processing failures", () => {
		it("returns 503 and records error when use case throws unknown error", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "customer.subscription.updated",
					data: { id: "sub_test123" },
				}),
			);
			mockUseCases.syncSubscriptionStatus.mockRejectedValue(
				new Error("sync failed"),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			const response = await handler(params);
			await params.flushBackground();

			expect(response.status).toBe(503);
			expect(mockStripeEventRepository.markError).toHaveBeenCalledWith(
				"evt_test123",
				"sync failed",
			);
			expect(mockStripeEventRepository.markProcessed).not.toHaveBeenCalled();
			expect(mockLogger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "memberships.stripe_webhook.processing_failed",
					error: "sync failed",
					details: expect.objectContaining({ retryable: true }),
				}),
			);
		});

		it("handles non-Error thrown values from handlers", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "customer.subscription.deleted",
					data: { id: "sub_test123" },
				}),
			);
			mockUseCases.syncSubscriptionStatus.mockRejectedValue(
				"string rejection" as unknown,
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			const response = await handler(params);
			await params.flushBackground();

			expect(response.status).toBe(503);
			expect(mockStripeEventRepository.markError).toHaveBeenCalledWith(
				"evt_test123",
				"string rejection",
			);
		});

		it("returns 200 for terminal domain AppError so Stripe stops retrying", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "customer.subscription.updated",
					data: { id: "sub_test123" },
				}),
			);
			mockUseCases.syncSubscriptionStatus.mockRejectedValue(
				new AppError({
					code: "not_found:subscription",
					message: "Subscription not found",
					category: "not_found",
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			const response = await handler(params);
			await params.flushBackground();

			expect(response.status).toBe(200);
			expect(mockStripeEventRepository.markProcessed).toHaveBeenCalledWith(
				"evt_test123",
			);
			expect(mockStripeEventRepository.markError).not.toHaveBeenCalled();
			expect(mockLogger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "memberships.stripe_webhook.processing_failed",
					error: "Subscription not found",
					details: expect.objectContaining({ retryable: false }),
				}),
			);
		});

		it("returns 200 for checkout.session.completed mismatch conflict and marks event as processed", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_checkout_mismatch_123",
					eventType: "checkout.session.completed",
					data: { id: "cs_test123", mode: "subscription" },
				}),
			);
			mockUseCases.processCheckoutCompleted.mockRejectedValue(
				new AppError({
					code: "conflict:invite_checkout_session_mismatch",
					message:
						"Checkout session does not match the session linked to this invite.",
					category: "conflict",
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			const response = await handler(params);
			await params.flushBackground();

			expect(response.status).toBe(200);
			expect(mockUseCases.processCheckoutCompleted).toHaveBeenCalledWith({
				sessionId: "cs_test123",
			});
			expect(mockStripeEventRepository.markProcessed).toHaveBeenCalledWith(
				"evt_checkout_mismatch_123",
			);
			expect(mockStripeEventRepository.markError).not.toHaveBeenCalled();
			expect(mockLogger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "memberships.stripe_webhook.processing_failed",
					details: expect.objectContaining({ retryable: false }),
				}),
			);
		});

		it("returns 503 when markProcessed fails for terminal domain error (avoids stuck record)", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "customer.subscription.updated",
					data: { id: "sub_test123" },
				}),
			);
			mockUseCases.syncSubscriptionStatus.mockRejectedValue(
				new AppError({
					code: "not_found:subscription",
					message: "Subscription not found",
					category: "not_found",
				}),
			);
			mockStripeEventRepository.markProcessed.mockRejectedValue(
				new Error("DB write failed"),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			const response = await handler(params);
			await params.flushBackground();

			expect(response.status).toBe(503);
			expect(mockStripeEventRepository.markProcessed).toHaveBeenCalledWith(
				"evt_test123",
			);
			expect(mockLogger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "memberships.stripe_webhook.mark_processed_failed",
				}),
			);
		});

		it("returns 503 when markError fails for retryable error (avoids stuck record)", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "customer.subscription.updated",
					data: { id: "sub_test123" },
				}),
			);
			mockUseCases.syncSubscriptionStatus.mockRejectedValue(
				new AppError({
					code: "server_error:db_connection",
					message: "Connection refused",
					category: "system",
				}),
			);
			mockStripeEventRepository.markError.mockRejectedValue(
				new Error("DB write failed"),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			const response = await handler(params);
			await params.flushBackground();

			expect(response.status).toBe(503);
			expect(mockStripeEventRepository.markError).toHaveBeenCalledWith(
				"evt_test123",
				"Connection refused",
			);
			expect(mockLogger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "memberships.stripe_webhook.mark_error_failed",
				}),
			);
		});

		it("returns 503 for system-category AppError (transient infrastructure failure)", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "customer.subscription.updated",
					data: { id: "sub_test123" },
				}),
			);
			mockUseCases.syncSubscriptionStatus.mockRejectedValue(
				new AppError({
					code: "server_error:db_connection",
					message: "Connection refused",
					category: "system",
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			const response = await handler(params);
			await params.flushBackground();

			expect(response.status).toBe(503);
			expect(mockStripeEventRepository.markError).toHaveBeenCalledWith(
				"evt_test123",
				"Connection refused",
			);
			expect(mockStripeEventRepository.markProcessed).not.toHaveBeenCalled();
			expect(mockLogger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "memberships.stripe_webhook.processing_failed",
					details: expect.objectContaining({ retryable: true }),
				}),
			);
		});
	});

	describe("buildSafePayload", () => {
		it("stores a sanitized payload for checkout events", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "checkout.session.completed",
					data: {
						id: "cs_test123",
						mode: "subscription",
						customer_details: { email: "user@example.com" },
					},
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			await handler(createParams());

			expect(
				mockStripeEventRepository.markProcessingIfNotProcessed,
			).toHaveBeenCalledWith({
				stripeEventId: "evt_test123",
				eventType: "checkout.session.completed",
				payload: { sessionId: "cs_test123", mode: "subscription" },
			});
		});

		it("stores sanitized payload for subscription updated events", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "customer.subscription.updated",
					data: { id: "sub_test123", plan: { amount: 999 } },
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			await handler(createParams());

			expect(
				mockStripeEventRepository.markProcessingIfNotProcessed,
			).toHaveBeenCalledWith({
				stripeEventId: "evt_test123",
				eventType: "customer.subscription.updated",
				payload: { subscriptionId: "sub_test123" },
			});
		});

		it("stores sanitized payload for subscription deleted events", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "customer.subscription.deleted",
					data: { id: "sub_test123" },
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			await handler(createParams());

			expect(
				mockStripeEventRepository.markProcessingIfNotProcessed,
			).toHaveBeenCalledWith({
				stripeEventId: "evt_test123",
				eventType: "customer.subscription.deleted",
				payload: { subscriptionId: "sub_test123" },
			});
		});

		it("stores sanitized payload for subscription created events", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "customer.subscription.created",
					data: { id: "sub_test123", items: { data: [] } },
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			await handler(createParams());

			expect(
				mockStripeEventRepository.markProcessingIfNotProcessed,
			).toHaveBeenCalledWith({
				stripeEventId: "evt_test123",
				eventType: "customer.subscription.created",
				payload: { subscriptionId: "sub_test123" },
			});
		});

		it("stores trial end timestamp in sanitized payload for trial_will_end", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_trial_123",
					eventType: "customer.subscription.trial_will_end",
					data: { id: "sub_trial_123", trial_end: 1_775_808_000 },
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			await handler(createParams());

			expect(
				mockStripeEventRepository.markProcessingIfNotProcessed,
			).toHaveBeenCalledWith({
				stripeEventId: "evt_trial_123",
				eventType: "customer.subscription.trial_will_end",
				payload: {
					subscriptionId: "sub_trial_123",
					trialEndsAtEpochSeconds: 1_775_808_000,
				},
			});
		});

		it("stores sanitized payload for invoice events", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "invoice.paid",
					data: {
						id: "in_test123",
						subscription: "sub_test123",
						amount_paid: 999,
					},
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			await handler(createParams());

			expect(
				mockStripeEventRepository.markProcessingIfNotProcessed,
			).toHaveBeenCalledWith({
				stripeEventId: "evt_test123",
				eventType: "invoice.paid",
				payload: {
					invoiceId: "in_test123",
					subscriptionId: "sub_test123",
				},
			});
		});

		it("stores objectId for unhandled event types with id", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "charge.succeeded",
					data: { id: "ch_test123", amount: 1000 },
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			await handler(createParams());

			expect(
				mockStripeEventRepository.markProcessingIfNotProcessed,
			).toHaveBeenCalledWith({
				stripeEventId: "evt_test123",
				eventType: "charge.succeeded",
				payload: { objectId: "ch_test123" },
			});
		});

		it("stores sanitized payload for checkout.session.expired events", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_expired_123",
					eventType: "checkout.session.expired",
					data: {
						id: "cs_expired_123",
						mode: "subscription",
						metadata: { inviteToken: `token_${"a".repeat(32)}` },
					},
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			await handler(createParams());

			expect(
				mockStripeEventRepository.markProcessingIfNotProcessed,
			).toHaveBeenCalledWith({
				stripeEventId: "evt_expired_123",
				eventType: "checkout.session.expired",
				payload: {
					sessionId: "cs_expired_123",
					mode: "subscription",
					inviteTokenPresent: true,
				},
			});
		});

		it("falls back to eventType when data is unparseable", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "checkout.session.completed",
					data: null,
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			await handler(createParams());

			expect(
				mockStripeEventRepository.markProcessingIfNotProcessed,
			).toHaveBeenCalledWith({
				stripeEventId: "evt_test123",
				eventType: "checkout.session.completed",
				payload: { eventType: "checkout.session.completed" },
			});
		});

		it("falls back to eventType for unknown event with no id", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "some.unknown.event",
					data: { no_id_here: true },
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			await handler(createParams());

			expect(
				mockStripeEventRepository.markProcessingIfNotProcessed,
			).toHaveBeenCalledWith({
				stripeEventId: "evt_test123",
				eventType: "some.unknown.event",
				payload: { eventType: "some.unknown.event" },
			});
		});
	});

	describe("notification gateway", () => {
		it("sends success notification after checkout.session.completed", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "checkout.session.completed",
					data: { id: "cs_test123", mode: "subscription" },
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			await handler(params);
			await params.flushBackground();

			expect(mockNotificationGateway.sendAdminAlert).toHaveBeenCalledWith({
				title: "Stripe: checkout.session.completed",
				message: JSON.stringify({
					sessionId: "cs_test123",
					mode: "subscription",
				}),
			});
		});

		it("sends expiration notification after checkout.session.expired", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_expired_123",
					eventType: "checkout.session.expired",
					data: {
						id: "cs_expired_123",
						mode: "subscription",
						metadata: { inviteToken: `token_${"a".repeat(32)}` },
					},
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			await handler(params);
			await params.flushBackground();

			expect(mockNotificationGateway.sendAdminAlert).toHaveBeenCalledWith({
				title: "Stripe Checkout Expired",
				message: JSON.stringify({
					sessionId: "cs_expired_123",
					mode: "subscription",
					inviteTokenPresent: true,
				}),
			});
		});

		it("sends success notification after subscription updated", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "customer.subscription.updated",
					data: { id: "sub_test123" },
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			await handler(params);
			await params.flushBackground();

			expect(mockNotificationGateway.sendAdminAlert).toHaveBeenCalledWith({
				title: "Stripe: customer.subscription.updated",
				message: JSON.stringify({ subscriptionId: "sub_test123" }),
			});
		});

		it("sends success notification after trial_will_end", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_trial_123",
					eventType: "customer.subscription.trial_will_end",
					data: { id: "sub_trial_123", trial_end: 1_775_808_000 },
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			await handler(params);
			await params.flushBackground();

			expect(mockNotificationGateway.sendAdminAlert).toHaveBeenCalledWith({
				title: "Stripe: customer.subscription.trial_will_end",
				message: JSON.stringify({
					subscriptionId: "sub_trial_123",
					trialEndsAtEpochSeconds: 1_775_808_000,
				}),
			});
		});

		it("sends failure notification when handler throws", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "customer.subscription.updated",
					data: { id: "sub_test123" },
				}),
			);
			mockUseCases.syncSubscriptionStatus.mockRejectedValue(
				new Error("sync failed"),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			await handler(params);
			await params.flushBackground();

			expect(mockNotificationGateway.sendAdminAlert).toHaveBeenCalledWith({
				title: "Stripe Webhook Failed",
				message: "customer.subscription.updated: sync failed",
			});
		});

		it("does not break webhook processing when notification fails", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "checkout.session.completed",
					data: { id: "cs_test123", mode: "subscription" },
				}),
			);
			vi.mocked(mockNotificationGateway.sendAdminAlert).mockRejectedValue(
				new Error("notification failed"),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			const response = await handler(params);
			await params.flushBackground();

			expect(response.status).toBe(200);
			expect(mockStripeEventRepository.markProcessed).toHaveBeenCalledWith(
				"evt_test123",
			);
			expect(mockLogger.warn).toHaveBeenCalledWith({
				event: "memberships.stripe_webhook.notification_failed",
				error: "notification failed",
				details: {
					eventId: "evt_test123",
					eventType: "checkout.session.completed",
				},
			});
		});

		it("does not send notification for unhandled event types", async () => {
			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "unknown.event.type",
					data: {},
				}),
			);

			const handler = createStripeWebhookHandler(dependencies);
			const params = createParams();
			await handler(params);
			await params.flushBackground();

			expect(mockNotificationGateway.sendAdminAlert).not.toHaveBeenCalled();
		});

		it("works without notification gateway (optional dependency)", async () => {
			const depsWithoutNotification: StripeWebhookHandlerDependencies = {
				stripeGateway: mockStripeGateway,
				stripeEventRepository: mockStripeEventRepository,
				useCases: mockUseCases,
				logger: mockLogger,
			};

			vi.mocked(mockStripeGateway.verifyWebhookSignature).mockReturnValue(
				createVerifyWebhookResult({
					eventId: "evt_test123",
					eventType: "checkout.session.completed",
					data: { id: "cs_test123", mode: "subscription" },
				}),
			);

			const handler = createStripeWebhookHandler(depsWithoutNotification);
			const params = createParams();
			const response = await handler(params);
			await params.flushBackground();

			expect(response.status).toBe(200);
			expect(mockStripeEventRepository.markProcessed).toHaveBeenCalledWith(
				"evt_test123",
			);
		});
	});
});
