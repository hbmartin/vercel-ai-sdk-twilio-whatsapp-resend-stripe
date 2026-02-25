import Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NormalizedEmail } from "@/modules/kernel";
import type { Logger } from "@/modules/kernel/observability";
import type { StripeConfig } from "@/modules/memberships/config/server";
import {
	StripeCheckoutSessionUrlMissingError,
	StripeGatewayRequestFailedError,
	StripeSubscriptionBillingPeriodMissingError,
	StripeSubscriptionCustomerMissingError,
	StripeWebhookSignatureError,
} from "@/modules/memberships/domain/errors";
import {
	asInviteId,
	asStripeCheckoutSessionId,
	asStripeSubscriptionId,
} from "@/modules/memberships/domain/ids";
import { createStripeGateway } from "@/modules/memberships/infrastructure/stripe/stripe-gateway-adapter";

vi.mock("stripe", () => {
	const MockStripe = vi.fn();
	MockStripe.prototype.checkout = {
		sessions: {
			create: vi.fn(),
			retrieve: vi.fn(),
			expire: vi.fn(),
		},
	};
	MockStripe.prototype.customers = {
		create: vi.fn(),
	};
	MockStripe.prototype.subscriptions = {
		retrieve: vi.fn(),
	};
	MockStripe.prototype.invoices = {
		retrieve: vi.fn(),
	};
	MockStripe.prototype.webhooks = {
		constructEvent: vi.fn(),
	};
	return { default: MockStripe };
});

const createMockLogger = (): Logger => ({
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
	debug: vi.fn(),
	child: vi.fn().mockReturnThis(),
});

const createMockConfig = (): StripeConfig => ({
	secretKey: "sk_test_123",
	webhookSecret: "whsec_test_123",
	publishableKey: "pk_test_123",
	priceIdStandard: null,
	priceIdPremium: null,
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

describe("stripe-gateway-adapter", () => {
	let mockStripe: Stripe;
	let mockLogger: Logger;
	let mockConfig: StripeConfig;

	beforeEach(() => {
		vi.resetAllMocks();
		mockLogger = createMockLogger();
		mockConfig = createMockConfig();
		mockStripe = new Stripe("sk_test_123");
	});

	describe("createCheckoutSession", () => {
		it("creates a checkout session successfully", async () => {
			vi.mocked(mockStripe.customers.create).mockResolvedValue({
				id: "cus_test_123",
			} as Stripe.Customer);
			const mockSession = {
				id: "cs_test_123",
				url: "https://checkout.stripe.com/session123",
				customer: "cus_test_123",
			};
			vi.mocked(mockStripe.checkout.sessions.create).mockResolvedValue(
				mockSession as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = await gateway.createCheckoutSession({
				customerEmail: "test@example.com" as NormalizedEmail,
				stripePriceId: "price_test_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["stripePriceId"],
				trialDays: 14,
				successUrl: "https://example.com/success",
				cancelUrl: "https://example.com/cancel",
				expiresAtUnixSeconds: 1_769_990_400,
				metadata: {
					inviteToken: "token_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["inviteToken"],
					tierId: "standard" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["tierId"],
				},
				idempotencyKey: "idem_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["idempotencyKey"],
			});

			expect(result.id).toBe("cs_test_123");
			expect(result.url).toBe("https://checkout.stripe.com/session123");
			expect(result.customerId).toBe("cus_test_123");
		});

		it("passes expiresAtUnixSeconds as expires_at to Stripe", async () => {
			vi.mocked(mockStripe.customers.create).mockResolvedValue({
				id: "cus_test_123",
			} as Stripe.Customer);
			const mockSession = {
				id: "cs_test_expiry_123",
				url: "https://checkout.stripe.com/session-expiry",
				customer: "cus_test_123",
			};
			vi.mocked(mockStripe.checkout.sessions.create).mockResolvedValue(
				mockSession as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			await gateway.createCheckoutSession({
				customerEmail: "test@example.com" as NormalizedEmail,
				stripePriceId: "price_test_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["stripePriceId"],
				trialDays: 14,
				successUrl: "https://example.com/success",
				cancelUrl: "https://example.com/cancel",
				expiresAtUnixSeconds: 1_769_983_200,
				metadata: {
					inviteToken: "token_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["inviteToken"],
					tierId: "standard" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["tierId"],
				},
				idempotencyKey: "idem_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["idempotencyKey"],
			});

			const sessionParams = vi.mocked(mockStripe.checkout.sessions.create).mock
				.calls[0]?.[0];
			expect(sessionParams).toMatchObject({
				expires_at: 1_769_983_200,
			});
		});

		it("sets customer_update.address to auto for automatic tax", async () => {
			vi.mocked(mockStripe.customers.create).mockResolvedValue({
				id: "cus_test_123",
			} as Stripe.Customer);
			vi.mocked(mockStripe.checkout.sessions.create).mockResolvedValue({
				id: "cs_test_address_auto",
				url: "https://checkout.stripe.com/session-address-auto",
				customer: "cus_test_123",
			} as Stripe.Checkout.Session);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			await gateway.createCheckoutSession({
				customerEmail: "test@example.com" as NormalizedEmail,
				stripePriceId: "price_test_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["stripePriceId"],
				trialDays: 14,
				successUrl: "https://example.com/success",
				cancelUrl: "https://example.com/cancel",
				expiresAtUnixSeconds: 1_769_990_400,
				metadata: {
					inviteToken: "token_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["inviteToken"],
					tierId: "standard" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["tierId"],
				},
				idempotencyKey: "idem_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["idempotencyKey"],
			});

			const sessionParams = vi.mocked(mockStripe.checkout.sessions.create).mock
				.calls[0]?.[0];
			expect(sessionParams).toMatchObject({
				customer_update: {
					address: "auto",
				},
			});
		});

		it("forwards expiresAtUnixSeconds directly as expires_at to Stripe", async () => {
			vi.mocked(mockStripe.customers.create).mockResolvedValue({
				id: "cus_test_123",
			} as Stripe.Customer);
			const mockSession = {
				id: "cs_test_expiry_default",
				url: "https://checkout.stripe.com/session-expiry-default",
				customer: "cus_test_123",
			};
			vi.mocked(mockStripe.checkout.sessions.create).mockResolvedValue(
				mockSession as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			await gateway.createCheckoutSession({
				customerEmail: "test@example.com" as NormalizedEmail,
				stripePriceId: "price_test_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["stripePriceId"],
				trialDays: 14,
				successUrl: "https://example.com/success",
				cancelUrl: "https://example.com/cancel",
				expiresAtUnixSeconds: 1_770_026_400,
				metadata: {
					inviteToken: "token_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["inviteToken"],
					tierId: "standard" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["tierId"],
				},
				idempotencyKey: "idem_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["idempotencyKey"],
			});

			const sessionParams = vi.mocked(mockStripe.checkout.sessions.create).mock
				.calls[0]?.[0];
			expect(sessionParams).toMatchObject({
				expires_at: 1_770_026_400,
			});
		});

		it("lets Stripe choose payment methods and sets client reference ID", async () => {
			vi.mocked(mockStripe.customers.create).mockResolvedValue({
				id: "cus_test_123",
			} as Stripe.Customer);
			const mockSession = {
				id: "cs_test_client_reference",
				url: "https://checkout.stripe.com/session-client-ref",
				customer: "cus_test_123",
			};
			vi.mocked(mockStripe.checkout.sessions.create).mockResolvedValue(
				mockSession as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			await gateway.createCheckoutSession({
				customerEmail: "test@example.com" as NormalizedEmail,
				stripePriceId: "price_test_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["stripePriceId"],
				trialDays: 14,
				successUrl: "https://example.com/success",
				cancelUrl: "https://example.com/cancel",
				expiresAtUnixSeconds: 1_769_990_400,
				inviteId: asInviteId("invite-123"),
				metadata: {
					inviteToken: "token_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["inviteToken"],
					tierId: "standard" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["tierId"],
				},
				idempotencyKey: "idem_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["idempotencyKey"],
			});

			const sessionParams = vi.mocked(mockStripe.checkout.sessions.create).mock
				.calls[0]?.[0];
			expect(sessionParams).toBeDefined();
			expect(sessionParams).toMatchObject({
				client_reference_id: "invite-123",
			});
			expect(sessionParams).not.toHaveProperty("payment_method_types");
		});

		it("logs API duration on successful checkout session creation", async () => {
			vi.mocked(mockStripe.customers.create).mockResolvedValue({
				id: "cus_test_456",
			} as Stripe.Customer);
			const mockSession = {
				id: "cs_test_456",
				url: "https://checkout.stripe.com/session456",
				customer: "cus_test_456",
			};
			vi.mocked(mockStripe.checkout.sessions.create).mockResolvedValue(
				mockSession as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			await gateway.createCheckoutSession({
				customerEmail: "test@example.com" as NormalizedEmail,
				stripePriceId: "price_test_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["stripePriceId"],
				trialDays: 14,
				successUrl: "https://example.com/success",
				cancelUrl: "https://example.com/cancel",
				expiresAtUnixSeconds: 1_769_990_400,
				metadata: {
					inviteToken: "token_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["inviteToken"],
					tierId: "standard" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["tierId"],
				},
				idempotencyKey: "idem_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["idempotencyKey"],
			});

			expect(mockLogger.info).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "memberships.stripe_gateway.checkout_session_created",
					details: expect.objectContaining({
						durationMs: expect.any(Number),
					}),
				}),
			);
		});

		it("creates session with existing customer ID", async () => {
			const mockSession = {
				id: "cs_test_123",
				url: "https://checkout.stripe.com/session123",
				customer: "cus_existing_123",
			};
			vi.mocked(mockStripe.checkout.sessions.create).mockResolvedValue(
				mockSession as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			await gateway.createCheckoutSession({
				customerEmail: "test@example.com" as NormalizedEmail,
				existingCustomerId: "cus_existing_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["existingCustomerId"],
				stripePriceId: "price_test_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["stripePriceId"],
				trialDays: 7,
				expiresAtUnixSeconds: 1_769_990_400,
				successUrl: "https://example.com/success",
				cancelUrl: "https://example.com/cancel",
				metadata: {
					inviteToken: "token_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["inviteToken"],
					tierId: "standard" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["tierId"],
				},
				idempotencyKey: "idem_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["idempotencyKey"],
			});

			expect(mockStripe.checkout.sessions.create).toHaveBeenCalledWith(
				expect.objectContaining({
					customer: "cus_existing_123",
				}),
				expect.objectContaining({
					idempotencyKey: "idem_123",
				}),
			);
		});

		it("throws StripeCheckoutSessionUrlMissingError when URL is missing", async () => {
			vi.mocked(mockStripe.customers.create).mockResolvedValue({
				id: "cus_test_123",
			} as Stripe.Customer);
			const mockSession = {
				id: "cs_test_123",
				url: null,
				customer: null,
			};
			vi.mocked(mockStripe.checkout.sessions.create).mockResolvedValue(
				mockSession as unknown as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});

			await expect(
				gateway.createCheckoutSession({
					customerEmail: "test@example.com" as NormalizedEmail,
					stripePriceId: "price_test_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["stripePriceId"],
					trialDays: 14,
					successUrl: "https://example.com/success",
					cancelUrl: "https://example.com/cancel",
					expiresAtUnixSeconds: 1_769_990_400,
					metadata: {
						inviteToken: "token_123" as Parameters<
							typeof gateway.createCheckoutSession
						>[0]["metadata"]["inviteToken"],
						tierId: "standard" as Parameters<
							typeof gateway.createCheckoutSession
						>[0]["metadata"]["tierId"],
					},
					idempotencyKey: "idem_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["idempotencyKey"],
				}),
			).rejects.toBeInstanceOf(StripeCheckoutSessionUrlMissingError);
		});

		it("returns null customerId when customer is not a string", async () => {
			vi.mocked(mockStripe.customers.create).mockResolvedValue({
				id: "cus_test_123",
			} as Stripe.Customer);
			const mockSession = {
				id: "cs_test_123",
				url: "https://checkout.stripe.com/session123",
				customer: null,
			};
			vi.mocked(mockStripe.checkout.sessions.create).mockResolvedValue(
				mockSession as unknown as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = await gateway.createCheckoutSession({
				customerEmail: "test@example.com" as NormalizedEmail,
				stripePriceId: "price_test_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["stripePriceId"],
				trialDays: 14,
				successUrl: "https://example.com/success",
				cancelUrl: "https://example.com/cancel",
				expiresAtUnixSeconds: 1_769_990_400,
				metadata: {
					inviteToken: "token_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["inviteToken"],
					tierId: "standard" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["tierId"],
				},
				idempotencyKey: "idem_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["idempotencyKey"],
			});

			expect(result.customerId).toBeNull();
		});
	});

	describe("customer pre-creation for checkout", () => {
		it("pre-creates customer with name, email, and phone when all are provided", async () => {
			vi.mocked(mockStripe.customers.create).mockResolvedValue({
				id: "cus_precreated_123",
			} as Stripe.Customer);
			const mockSession = {
				id: "cs_test_123",
				url: "https://checkout.stripe.com/session123",
				customer: "cus_precreated_123",
			};
			vi.mocked(mockStripe.checkout.sessions.create).mockResolvedValue(
				mockSession as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = await gateway.createCheckoutSession({
				customerEmail: "test@example.com" as NormalizedEmail,
				customerName: "Jane Doe",
				customerPhone: "+15551234567",
				stripePriceId: "price_test_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["stripePriceId"],
				trialDays: 14,
				successUrl: "https://example.com/success",
				cancelUrl: "https://example.com/cancel",
				expiresAtUnixSeconds: 1_769_990_400,
				metadata: {
					inviteToken: "token_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["inviteToken"],
					tierId: "standard" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["tierId"],
				},
				idempotencyKey: "idem_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["idempotencyKey"],
			});

			expect(mockStripe.customers.create).toHaveBeenCalledWith(
				{ email: "test@example.com", name: "Jane Doe", phone: "+15551234567" },
				{ idempotencyKey: "customer:token_123" },
			);
			expect(mockStripe.checkout.sessions.create).toHaveBeenCalledWith(
				expect.objectContaining({ customer: "cus_precreated_123" }),
				expect.anything(),
			);
			expect(result.customerId).toBe("cus_precreated_123");
		});

		it("pre-creates customer with email only when no customerName is provided", async () => {
			vi.mocked(mockStripe.customers.create).mockResolvedValue({
				id: "cus_email_only_123",
			} as Stripe.Customer);
			const mockSession = {
				id: "cs_test_123",
				url: "https://checkout.stripe.com/session123",
				customer: "cus_email_only_123",
			};
			vi.mocked(mockStripe.checkout.sessions.create).mockResolvedValue(
				mockSession as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			await gateway.createCheckoutSession({
				customerEmail: "test@example.com" as NormalizedEmail,
				stripePriceId: "price_test_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["stripePriceId"],
				trialDays: 14,
				successUrl: "https://example.com/success",
				cancelUrl: "https://example.com/cancel",
				expiresAtUnixSeconds: 1_769_990_400,
				metadata: {
					inviteToken: "token_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["inviteToken"],
					tierId: "standard" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["tierId"],
				},
				idempotencyKey: "idem_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["idempotencyKey"],
			});

			expect(mockStripe.customers.create).toHaveBeenCalledWith(
				{ email: "test@example.com" },
				{ idempotencyKey: "customer:token_123" },
			);
			expect(mockStripe.checkout.sessions.create).toHaveBeenCalledWith(
				expect.objectContaining({ customer: "cus_email_only_123" }),
				expect.anything(),
			);
		});

		it("skips customer creation when existingCustomerId is provided even with customerName", async () => {
			const mockSession = {
				id: "cs_test_123",
				url: "https://checkout.stripe.com/session123",
				customer: "cus_existing_123",
			};
			vi.mocked(mockStripe.checkout.sessions.create).mockResolvedValue(
				mockSession as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			await gateway.createCheckoutSession({
				customerEmail: "test@example.com" as NormalizedEmail,
				customerName: "Jane Doe",
				existingCustomerId: "cus_existing_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["existingCustomerId"],
				stripePriceId: "price_test_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["stripePriceId"],
				trialDays: 14,
				successUrl: "https://example.com/success",
				cancelUrl: "https://example.com/cancel",
				expiresAtUnixSeconds: 1_769_990_400,
				metadata: {
					inviteToken: "token_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["inviteToken"],
					tierId: "standard" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["tierId"],
				},
				idempotencyKey: "idem_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["idempotencyKey"],
			});

			expect(mockStripe.customers.create).not.toHaveBeenCalled();
			expect(mockStripe.checkout.sessions.create).toHaveBeenCalledWith(
				expect.objectContaining({ customer: "cus_existing_123" }),
				expect.anything(),
			);
		});

		it("throws StripeGatewayRequestFailedError when customer creation fails", async () => {
			vi.mocked(mockStripe.customers.create).mockRejectedValue({
				statusCode: 400,
				code: "parameter_invalid",
				message: "Invalid email",
				requestId: "req_cust_fail",
			} as unknown);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});

			await expect(
				gateway.createCheckoutSession({
					customerEmail: "bad@example.com" as NormalizedEmail,
					customerName: "Jane Doe",
					stripePriceId: "price_test_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["stripePriceId"],
					trialDays: 14,
					successUrl: "https://example.com/success",
					cancelUrl: "https://example.com/cancel",
					expiresAtUnixSeconds: 1_769_990_400,
					metadata: {
						inviteToken: "token_123" as Parameters<
							typeof gateway.createCheckoutSession
						>[0]["metadata"]["inviteToken"],
						tierId: "standard" as Parameters<
							typeof gateway.createCheckoutSession
						>[0]["metadata"]["tierId"],
					},
					idempotencyKey: "idem_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["idempotencyKey"],
				}),
			).rejects.toBeInstanceOf(StripeGatewayRequestFailedError);
			expect(mockStripe.checkout.sessions.create).not.toHaveBeenCalled();
		});

		it("logs customer creation lifecycle events", async () => {
			vi.mocked(mockStripe.customers.create).mockResolvedValue({
				id: "cus_logged_123",
			} as Stripe.Customer);
			const mockSession = {
				id: "cs_test_123",
				url: "https://checkout.stripe.com/session123",
				customer: "cus_logged_123",
			};
			vi.mocked(mockStripe.checkout.sessions.create).mockResolvedValue(
				mockSession as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			await gateway.createCheckoutSession({
				customerEmail: "test@example.com" as NormalizedEmail,
				customerName: "Jane Doe",
				stripePriceId: "price_test_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["stripePriceId"],
				trialDays: 14,
				successUrl: "https://example.com/success",
				cancelUrl: "https://example.com/cancel",
				expiresAtUnixSeconds: 1_769_990_400,
				metadata: {
					inviteToken: "token_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["inviteToken"],
					tierId: "standard" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["tierId"],
				},
				idempotencyKey: "idem_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["idempotencyKey"],
			});

			expect(mockLogger.info).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "memberships.stripe_gateway.create_customer_started",
					details: expect.objectContaining({
						email: "test@example.com",
					}),
				}),
			);
			expect(mockLogger.info).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "memberships.stripe_gateway.create_customer_succeeded",
					details: expect.objectContaining({
						customerId: "cus_logged_123",
						durationMs: expect.any(Number),
					}),
				}),
			);
		});
	});

	describe("getCheckoutSession", () => {
		it("retrieves checkout session with string customer", async () => {
			const mockSession = {
				id: "cs_test_123",
				customer: "cus_test_123",
				customer_details: {
					email: "test@example.com",
					phone: "+14155551234",
				},
				subscription: "sub_test_123",
				status: "complete",
				metadata: {
					inviteToken: "token_123",
					tierId: "standard",
				},
			};
			vi.mocked(mockStripe.checkout.sessions.retrieve).mockResolvedValue(
				mockSession as unknown as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = await gateway.getCheckoutSession(
				asStripeCheckoutSessionId("cs_test_123"),
			);

			expect(result).not.toBeNull();
			expect(result?.customerId).toBe("cus_test_123");
			expect(result?.subscriptionId).toBe("sub_test_123");
			expect(result?.status).toBe("complete");
		});

		it("retrieves checkout session with expanded customer object", async () => {
			const mockSession = {
				id: "cs_test_123",
				customer: { id: "cus_test_456" },
				customer_details: {
					email: "test@example.com",
					phone: "+14155551234",
				},
				subscription: { id: "sub_test_456" },
				status: "complete",
				metadata: {},
			};
			vi.mocked(mockStripe.checkout.sessions.retrieve).mockResolvedValue(
				mockSession as unknown as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = await gateway.getCheckoutSession(
				asStripeCheckoutSessionId("cs_test_123"),
			);

			expect(result?.customerId).toBe("cus_test_456");
			expect(result?.subscriptionId).toBe("sub_test_456");
		});

		it("returns null customerId when customer is null", async () => {
			const mockSession = {
				id: "cs_test_123",
				customer: null,
				customer_details: null,
				subscription: null,
				status: "open",
				metadata: {},
			};
			vi.mocked(mockStripe.checkout.sessions.retrieve).mockResolvedValue(
				mockSession as unknown as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = await gateway.getCheckoutSession(
				asStripeCheckoutSessionId("cs_test_123"),
			);

			expect(result?.customerId).toBeNull();
			expect(result?.subscriptionId).toBeNull();
		});

		it("returns null when Stripe reports not found", async () => {
			vi.mocked(mockStripe.checkout.sessions.retrieve).mockRejectedValue({
				statusCode: 404,
				code: "resource_missing",
				message: "Session not found",
			} as unknown);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = await gateway.getCheckoutSession(
				asStripeCheckoutSessionId("cs_test_123"),
			);

			expect(result).toBeNull();
			expect(mockLogger.info).toHaveBeenCalled();
		});

		it("throws StripeGatewayRequestFailedError on non-not-found errors", async () => {
			vi.mocked(mockStripe.checkout.sessions.retrieve).mockRejectedValue({
				statusCode: 500,
				code: "api_error",
				message: "Stripe unavailable",
			} as unknown);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});

			await expect(
				gateway.getCheckoutSession(asStripeCheckoutSessionId("cs_test_123")),
			).rejects.toBeInstanceOf(StripeGatewayRequestFailedError);
		});

		it("defaults status to expired when null", async () => {
			const mockSession = {
				id: "cs_test_123",
				customer: null,
				customer_details: null,
				subscription: null,
				status: null,
				metadata: {},
			};
			vi.mocked(mockStripe.checkout.sessions.retrieve).mockResolvedValue(
				mockSession as unknown as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = await gateway.getCheckoutSession(
				asStripeCheckoutSessionId("cs_test_123"),
			);

			expect(result?.status).toBe("expired");
		});
	});

	describe("expireCheckoutSession", () => {
		it("expires checkout session when open", async () => {
			vi.mocked(mockStripe.checkout.sessions.expire).mockResolvedValue({
				id: "cs_test_123",
				status: "expired",
			} as Stripe.Checkout.Session);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});

			const result = await gateway.expireCheckoutSession(
				asStripeCheckoutSessionId("cs_test_123"),
			);

			expect(result).toBe("expired");
			expect(mockStripe.checkout.sessions.expire).toHaveBeenCalledWith(
				"cs_test_123",
			);
		});

		it("returns not_found when checkout session is missing", async () => {
			vi.mocked(mockStripe.checkout.sessions.expire).mockRejectedValue({
				statusCode: 404,
				code: "resource_missing",
				message: "Session not found",
			} as unknown);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});

			const result = await gateway.expireCheckoutSession(
				asStripeCheckoutSessionId("cs_test_missing"),
			);

			expect(result).toBe("not_found");
		});

		it("returns already_terminal when expiration races with completion", async () => {
			vi.mocked(mockStripe.checkout.sessions.expire).mockRejectedValue({
				statusCode: 400,
				code: "invalid_request_error",
				message: "Session is not expireable",
			} as unknown);
			vi.mocked(mockStripe.checkout.sessions.retrieve).mockResolvedValue({
				id: "cs_test_123",
				status: "complete",
			} as Stripe.Checkout.Session);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});

			const result = await gateway.expireCheckoutSession(
				asStripeCheckoutSessionId("cs_test_123"),
			);

			expect(result).toBe("already_terminal");
			expect(mockStripe.checkout.sessions.retrieve).toHaveBeenCalledWith(
				"cs_test_123",
			);
		});

		it("throws when expiration fails and session is still open", async () => {
			vi.mocked(mockStripe.checkout.sessions.expire).mockRejectedValue({
				statusCode: 500,
				code: "api_error",
				message: "Stripe unavailable",
			} as unknown);
			vi.mocked(mockStripe.checkout.sessions.retrieve).mockResolvedValue({
				id: "cs_test_123",
				status: "open",
			} as Stripe.Checkout.Session);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});

			await expect(
				gateway.expireCheckoutSession(asStripeCheckoutSessionId("cs_test_123")),
			).rejects.toBeInstanceOf(StripeGatewayRequestFailedError);
		});
	});

	describe("getSubscription", () => {
		it("retrieves subscription with string customer", async () => {
			const now = Date.now() / 1000;
			const mockSubscription = {
				id: "sub_test_123",
				customer: "cus_test_123",
				status: "active",
				items: {
					data: [
						{
							current_period_start: now,
							current_period_end: now + 30 * 24 * 60 * 60,
						},
					],
				},
				trial_end: now + 7 * 24 * 60 * 60,
				canceled_at: null,
				latest_invoice: "in_test_123",
			};
			vi.mocked(mockStripe.subscriptions.retrieve).mockResolvedValue(
				mockSubscription as unknown as Stripe.Subscription,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = await gateway.getSubscription(
				asStripeSubscriptionId("sub_test_123"),
			);

			expect(result).not.toBeNull();
			expect(result?.customerId).toBe("cus_test_123");
			expect(result?.status).toBe("active");
			expect(result?.trialEnd).not.toBeNull();
		});

		it("retrieves subscription with expanded customer object", async () => {
			const now = Date.now() / 1000;
			const mockSubscription = {
				id: "sub_test_123",
				customer: { id: "cus_test_456" },
				status: "active",
				items: {
					data: [
						{
							current_period_start: now,
							current_period_end: now + 30 * 24 * 60 * 60,
						},
					],
				},
				trial_end: null,
				canceled_at: null,
				latest_invoice: { id: "in_test_456" },
			};
			vi.mocked(mockStripe.subscriptions.retrieve).mockResolvedValue(
				mockSubscription as unknown as Stripe.Subscription,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = await gateway.getSubscription(
				asStripeSubscriptionId("sub_test_123"),
			);

			expect(result?.customerId).toBe("cus_test_456");
			expect(result?.latestInvoiceId).toBe("in_test_456");
		});

		it("throws StripeSubscriptionCustomerMissingError when customer is missing", async () => {
			const now = Date.now() / 1000;
			const mockSubscription = {
				id: "sub_test_123",
				customer: null,
				status: "active",
				items: {
					data: [
						{
							current_period_start: now,
							current_period_end: now + 30 * 24 * 60 * 60,
						},
					],
				},
				trial_end: null,
				canceled_at: null,
				latest_invoice: null,
			};
			vi.mocked(mockStripe.subscriptions.retrieve).mockResolvedValue(
				mockSubscription as unknown as Stripe.Subscription,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});

			await expect(
				gateway.getSubscription(asStripeSubscriptionId("sub_test_123")),
			).rejects.toBeInstanceOf(StripeSubscriptionCustomerMissingError);
		});

		it("throws StripeSubscriptionBillingPeriodMissingError when billing period is missing", async () => {
			const mockSubscription = {
				id: "sub_test_123",
				customer: "cus_test_123",
				status: "active",
				items: {
					data: [
						{
							current_period_start: undefined,
							current_period_end: undefined,
						},
					],
				},
				trial_end: null,
				canceled_at: null,
				latest_invoice: null,
			};
			vi.mocked(mockStripe.subscriptions.retrieve).mockResolvedValue(
				mockSubscription as unknown as Stripe.Subscription,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});

			await expect(
				gateway.getSubscription(asStripeSubscriptionId("sub_test_123")),
			).rejects.toBeInstanceOf(StripeSubscriptionBillingPeriodMissingError);
		});

		it("returns null when Stripe reports subscription not found", async () => {
			vi.mocked(mockStripe.subscriptions.retrieve).mockRejectedValue({
				statusCode: 404,
				code: "resource_missing",
				message: "Subscription not found",
			} as unknown);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = await gateway.getSubscription(
				asStripeSubscriptionId("sub_test_123"),
			);

			expect(result).toBeNull();
			expect(mockLogger.info).toHaveBeenCalled();
		});

		it("throws StripeGatewayRequestFailedError on non-not-found errors", async () => {
			vi.mocked(mockStripe.subscriptions.retrieve).mockRejectedValue({
				statusCode: 502,
				code: "api_error",
				message: "Stripe timeout",
			} as unknown);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});

			await expect(
				gateway.getSubscription(asStripeSubscriptionId("sub_test_123")),
			).rejects.toBeInstanceOf(StripeGatewayRequestFailedError);
		});

		it("maps all subscription statuses correctly", async () => {
			const now = Date.now() / 1000;
			const statuses = [
				"trialing",
				"active",
				"past_due",
				"canceled",
				"unpaid",
				"incomplete",
				"incomplete_expired",
				"paused",
			] as const;

			for (const status of statuses) {
				const mockSubscription = {
					id: "sub_test_123",
					customer: "cus_test_123",
					status,
					items: {
						data: [
							{
								current_period_start: now,
								current_period_end: now + 30 * 24 * 60 * 60,
							},
						],
					},
					trial_end: null,
					canceled_at: null,
					latest_invoice: null,
				};
				vi.mocked(mockStripe.subscriptions.retrieve).mockResolvedValue(
					mockSubscription as unknown as Stripe.Subscription,
				);

				const gateway = createStripeGateway({
					config: mockConfig,
					logger: mockLogger,
				});
				const result = await gateway.getSubscription(
					asStripeSubscriptionId("sub_test_123"),
				);

				expect(result?.status).toBe(status);
			}
		});

		it("includes canceledAt when subscription is canceled", async () => {
			const now = Date.now() / 1000;
			const canceledAt = now - 60 * 60;
			const mockSubscription = {
				id: "sub_test_123",
				customer: "cus_test_123",
				status: "canceled",
				items: {
					data: [
						{
							current_period_start: now - 30 * 24 * 60 * 60,
							current_period_end: now,
						},
					],
				},
				trial_end: null,
				canceled_at: canceledAt,
				latest_invoice: null,
			};
			vi.mocked(mockStripe.subscriptions.retrieve).mockResolvedValue(
				mockSubscription as unknown as Stripe.Subscription,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = await gateway.getSubscription(
				asStripeSubscriptionId("sub_test_123"),
			);

			expect(result?.canceledAt).not.toBeNull();
		});
	});

	describe("getInvoice", () => {
		it("retrieves invoice successfully", async () => {
			const mockInvoice = {
				id: "in_test_123",
				hosted_invoice_url: "https://invoice.stripe.com/i/test123",
				invoice_pdf: "https://invoice.stripe.com/pdf/test123",
				status: "paid",
			};
			vi.mocked(mockStripe.invoices.retrieve).mockResolvedValue(
				mockInvoice as unknown as Stripe.Invoice,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = await gateway.getInvoice("in_test_123");

			expect(result).not.toBeNull();
			expect(result?.id).toBe("in_test_123");
			expect(result?.status).toBe("paid");
			expect(result?.hostedInvoiceUrl).toBe(
				"https://invoice.stripe.com/i/test123",
			);
		});

		it("returns null when Stripe reports invoice not found", async () => {
			vi.mocked(mockStripe.invoices.retrieve).mockRejectedValue({
				statusCode: 404,
				code: "resource_missing",
				message: "Invoice not found",
			} as unknown);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = await gateway.getInvoice("in_test_123");

			expect(result).toBeNull();
			expect(mockLogger.info).toHaveBeenCalled();
		});

		it("throws StripeGatewayRequestFailedError on non-not-found errors", async () => {
			vi.mocked(mockStripe.invoices.retrieve).mockRejectedValue({
				statusCode: 500,
				code: "api_error",
				message: "Stripe error",
			} as unknown);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});

			await expect(gateway.getInvoice("in_test_123")).rejects.toBeInstanceOf(
				StripeGatewayRequestFailedError,
			);
		});
		it("handles null hosted_invoice_url and invoice_pdf", async () => {
			const mockInvoice = {
				id: "in_test_123",
				hosted_invoice_url: null,
				invoice_pdf: null,
				status: "draft",
			};
			vi.mocked(mockStripe.invoices.retrieve).mockResolvedValue(
				mockInvoice as unknown as Stripe.Invoice,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = await gateway.getInvoice("in_test_123");

			expect(result?.hostedInvoiceUrl).toBeNull();
			expect(result?.invoicePdf).toBeNull();
		});

		it("maps all invoice statuses correctly", async () => {
			const statuses = [
				"draft",
				"open",
				"paid",
				"uncollectible",
				"void",
			] as const;

			for (const status of statuses) {
				const mockInvoice = {
					id: "in_test_123",
					hosted_invoice_url: null,
					invoice_pdf: null,
					status,
				};
				vi.mocked(mockStripe.invoices.retrieve).mockResolvedValue(
					mockInvoice as unknown as Stripe.Invoice,
				);

				const gateway = createStripeGateway({
					config: mockConfig,
					logger: mockLogger,
				});
				const result = await gateway.getInvoice("in_test_123");

				expect(result?.status).toBe(status);
			}
		});

		it("defaults to draft for unknown status", async () => {
			const mockInvoice = {
				id: "in_test_123",
				hosted_invoice_url: null,
				invoice_pdf: null,
				status: null,
			};
			vi.mocked(mockStripe.invoices.retrieve).mockResolvedValue(
				mockInvoice as unknown as Stripe.Invoice,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = await gateway.getInvoice("in_test_123");

			expect(result?.status).toBe("draft");
		});
	});

	describe("verifyWebhookSignature", () => {
		it("verifies webhook signature successfully", () => {
			const mockEvent = createStripeEventFixture({
				id: "evt_test_123",
				type: "checkout.session.completed",
				dataObject: { id: "cs_test_123" },
			});
			vi.mocked(mockStripe.webhooks.constructEvent).mockReturnValue(mockEvent);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = gateway.verifyWebhookSignature("payload", "signature");

			expect(result.event).toEqual(mockEvent);
		});

		it("throws StripeWebhookSignatureError on invalid signature", () => {
			vi.mocked(mockStripe.webhooks.constructEvent).mockImplementation(() => {
				throw new Error("Invalid signature");
			});

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});

			expect(() =>
				gateway.verifyWebhookSignature("payload", "invalid_signature"),
			).toThrow(StripeWebhookSignatureError);
			expect(mockLogger.error).toHaveBeenCalled();
		});

		it("handles non-Error thrown values", () => {
			vi.mocked(mockStripe.webhooks.constructEvent).mockImplementation(() => {
				throw "string error";
			});

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});

			expect(() =>
				gateway.verifyWebhookSignature("payload", "signature"),
			).toThrow(StripeWebhookSignatureError);
		});

		it("verifies with Buffer payload", () => {
			const mockEvent = createStripeEventFixture({
				id: "evt_test_123",
				type: "checkout.session.completed",
				dataObject: { id: "cs_test_123" },
			});
			vi.mocked(mockStripe.webhooks.constructEvent).mockReturnValue(mockEvent);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = gateway.verifyWebhookSignature(
				Buffer.from("payload"),
				"signature",
			);

			expect(result.event.id).toBe("evt_test_123");
		});
	});

	describe("createCheckoutSession error handling", () => {
		it("throws StripeGatewayRequestFailedError when Stripe SDK throws", async () => {
			vi.mocked(mockStripe.customers.create).mockResolvedValue({
				id: "cus_test_123",
			} as Stripe.Customer);
			vi.mocked(mockStripe.checkout.sessions.create).mockRejectedValue({
				statusCode: 400,
				code: "parameter_invalid",
				type: "invalid_request_error",
				message: "Invalid price",
				requestId: "req_abc123",
			} as unknown);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});

			await expect(
				gateway.createCheckoutSession({
					customerEmail: "test@example.com" as NormalizedEmail,
					stripePriceId: "price_bad" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["stripePriceId"],
					trialDays: 0,
					successUrl: "https://example.com/success",
					cancelUrl: "https://example.com/cancel",
					expiresAtUnixSeconds: 1_769_990_400,
					metadata: {
						inviteToken: "token_123" as Parameters<
							typeof gateway.createCheckoutSession
						>[0]["metadata"]["inviteToken"],
						tierId: "standard" as Parameters<
							typeof gateway.createCheckoutSession
						>[0]["metadata"]["tierId"],
					},
					idempotencyKey: "idem_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["idempotencyKey"],
				}),
			).rejects.toBeInstanceOf(StripeGatewayRequestFailedError);
			expect(mockLogger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "memberships.stripe_gateway.create_checkout_session_failed",
					error: "Invalid price",
					details: expect.objectContaining({
						requestId: "req_abc123",
						stripeCode: "parameter_invalid",
						durationMs: expect.any(Number),
					}),
				}),
			);
		});

		it("omits phone_number_collection and custom_text from checkout params", async () => {
			vi.mocked(mockStripe.customers.create).mockResolvedValue({
				id: "cus_test_123",
			} as Stripe.Customer);
			const mockSession = {
				id: "cs_test_123",
				url: "https://checkout.stripe.com/session123",
				customer: "cus_test_123",
			};
			vi.mocked(mockStripe.checkout.sessions.create).mockResolvedValue(
				mockSession as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			await gateway.createCheckoutSession({
				customerEmail: "test@example.com" as NormalizedEmail,
				stripePriceId: "price_test_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["stripePriceId"],
				trialDays: 14,
				successUrl: "https://example.com/success",
				cancelUrl: "https://example.com/cancel",
				expiresAtUnixSeconds: 1_769_990_400,
				metadata: {
					inviteToken: "token_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["inviteToken"],
					tierId: "standard" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["tierId"],
				},
				idempotencyKey: "idem_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["idempotencyKey"],
			});

			const calledParams = vi.mocked(mockStripe.checkout.sessions.create).mock
				.calls[0]?.[0] as Record<string, unknown>;
			expect(calledParams).not.toHaveProperty("phone_number_collection");
			expect(calledParams).not.toHaveProperty("custom_text");
		});

		it("includes branding_settings when brandName is provided", async () => {
			vi.mocked(mockStripe.customers.create).mockResolvedValue({
				id: "cus_test_123",
			} as Stripe.Customer);
			const mockSession = {
				id: "cs_test_123",
				url: "https://checkout.stripe.com/session123",
				customer: "cus_test_123",
			};
			vi.mocked(mockStripe.checkout.sessions.create).mockResolvedValue(
				mockSession as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				brandName: "TestBrand",
				logger: mockLogger,
			});
			await gateway.createCheckoutSession({
				customerEmail: "test@example.com" as NormalizedEmail,
				stripePriceId: "price_test_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["stripePriceId"],
				trialDays: 14,
				successUrl: "https://example.com/success",
				cancelUrl: "https://example.com/cancel",
				expiresAtUnixSeconds: 1_769_990_400,
				metadata: {
					inviteToken: "token_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["inviteToken"],
					tierId: "standard" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["tierId"],
				},
				idempotencyKey: "idem_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["idempotencyKey"],
			});

			expect(mockStripe.checkout.sessions.create).toHaveBeenCalledWith(
				expect.objectContaining({
					branding_settings: { display_name: "TestBrand" },
				}),
				expect.anything(),
			);
		});

		it("omits branding_settings when brandName is not provided", async () => {
			vi.mocked(mockStripe.customers.create).mockResolvedValue({
				id: "cus_test_123",
			} as Stripe.Customer);
			const mockSession = {
				id: "cs_test_123",
				url: "https://checkout.stripe.com/session123",
				customer: "cus_test_123",
			};
			vi.mocked(mockStripe.checkout.sessions.create).mockResolvedValue(
				mockSession as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			await gateway.createCheckoutSession({
				customerEmail: "test@example.com" as NormalizedEmail,
				stripePriceId: "price_test_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["stripePriceId"],
				trialDays: 14,
				successUrl: "https://example.com/success",
				cancelUrl: "https://example.com/cancel",
				expiresAtUnixSeconds: 1_769_990_400,
				metadata: {
					inviteToken: "token_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["inviteToken"],
					tierId: "standard" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["tierId"],
				},
				idempotencyKey: "idem_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["idempotencyKey"],
			});

			const calledParams = vi.mocked(mockStripe.checkout.sessions.create).mock
				.calls[0]?.[0] as Record<string, unknown>;
			expect(calledParams).not.toHaveProperty("branding_settings");
		});

		it("sends trial_period_days: 0 to explicitly disable trials when trialDays is 0", async () => {
			vi.mocked(mockStripe.customers.create).mockResolvedValue({
				id: "cus_test_123",
			} as Stripe.Customer);
			const mockSession = {
				id: "cs_test_123",
				url: "https://checkout.stripe.com/session123",
				customer: "cus_test_123",
			};
			vi.mocked(mockStripe.checkout.sessions.create).mockResolvedValue(
				mockSession as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			await gateway.createCheckoutSession({
				customerEmail: "test@example.com" as NormalizedEmail,
				stripePriceId: "price_test_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["stripePriceId"],
				trialDays: 0,
				successUrl: "https://example.com/success",
				cancelUrl: "https://example.com/cancel",
				expiresAtUnixSeconds: 1_769_990_400,
				metadata: {
					inviteToken: "token_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["inviteToken"],
					tierId: "standard" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["tierId"],
				},
				idempotencyKey: "idem_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["idempotencyKey"],
			});

			expect(mockStripe.checkout.sessions.create).toHaveBeenCalledWith(
				expect.objectContaining({
					subscription_data: expect.objectContaining({
						trial_period_days: 0,
					}),
				}),
				expect.anything(),
			);
		});

		it("handles string error from Stripe SDK", async () => {
			vi.mocked(mockStripe.customers.create).mockResolvedValue({
				id: "cus_test_123",
			} as Stripe.Customer);
			vi.mocked(mockStripe.checkout.sessions.create).mockRejectedValue(
				"raw string error" as unknown,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});

			await expect(
				gateway.createCheckoutSession({
					customerEmail: "test@example.com" as NormalizedEmail,
					stripePriceId: "price_test_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["stripePriceId"],
					trialDays: 0,
					successUrl: "https://example.com/success",
					cancelUrl: "https://example.com/cancel",
					expiresAtUnixSeconds: 1_769_990_400,
					metadata: {
						inviteToken: "token_123" as Parameters<
							typeof gateway.createCheckoutSession
						>[0]["metadata"]["inviteToken"],
						tierId: "standard" as Parameters<
							typeof gateway.createCheckoutSession
						>[0]["metadata"]["tierId"],
					},
					idempotencyKey: "idem_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["idempotencyKey"],
				}),
			).rejects.toBeInstanceOf(StripeGatewayRequestFailedError);
		});

		it("handles non-object non-string error from Stripe SDK", async () => {
			vi.mocked(mockStripe.customers.create).mockResolvedValue({
				id: "cus_test_123",
			} as Stripe.Customer);
			vi.mocked(mockStripe.checkout.sessions.create).mockRejectedValue(
				42 as unknown,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});

			await expect(
				gateway.createCheckoutSession({
					customerEmail: "test@example.com" as NormalizedEmail,
					stripePriceId: "price_test_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["stripePriceId"],
					trialDays: 0,
					successUrl: "https://example.com/success",
					cancelUrl: "https://example.com/cancel",
					expiresAtUnixSeconds: 1_769_990_400,
					metadata: {
						inviteToken: "token_123" as Parameters<
							typeof gateway.createCheckoutSession
						>[0]["metadata"]["inviteToken"],
						tierId: "standard" as Parameters<
							typeof gateway.createCheckoutSession
						>[0]["metadata"]["tierId"],
					},
					idempotencyKey: "idem_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["idempotencyKey"],
				}),
			).rejects.toBeInstanceOf(StripeGatewayRequestFailedError);
		});

		it("handles Error instance that fails zod schema parse", async () => {
			vi.mocked(mockStripe.customers.create).mockResolvedValue({
				id: "cus_test_123",
			} as Stripe.Customer);
			const err = new Error("Stripe SDK error");
			// Adding a non-integer statusCode causes zod parse to fail,
			// exercising the `error instanceof Error` fallback branch
			Object.assign(err, { statusCode: "not_a_number" });
			vi.mocked(mockStripe.checkout.sessions.create).mockRejectedValue(err);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});

			await expect(
				gateway.createCheckoutSession({
					customerEmail: "test@example.com" as NormalizedEmail,
					stripePriceId: "price_test_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["stripePriceId"],
					trialDays: 0,
					successUrl: "https://example.com/success",
					cancelUrl: "https://example.com/cancel",
					expiresAtUnixSeconds: 1_769_990_400,
					metadata: {
						inviteToken: "token_123" as Parameters<
							typeof gateway.createCheckoutSession
						>[0]["metadata"]["inviteToken"],
						tierId: "standard" as Parameters<
							typeof gateway.createCheckoutSession
						>[0]["metadata"]["tierId"],
					},
					idempotencyKey: "idem_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["idempotencyKey"],
				}),
			).rejects.toBeInstanceOf(StripeGatewayRequestFailedError);
			expect(mockLogger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					error: "Stripe SDK error",
				}),
			);
		});
	});

	describe("getCheckoutSession edge cases", () => {
		it("logs API duration on successful getCheckoutSession", async () => {
			const mockSession = {
				id: "cs_test_123",
				customer: null,
				customer_details: null,
				subscription: null,
				status: "open",
				metadata: {},
			};
			vi.mocked(mockStripe.checkout.sessions.retrieve).mockResolvedValue(
				mockSession as unknown as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});

			await gateway.getCheckoutSession(
				asStripeCheckoutSessionId("cs_test_123"),
			);

			expect(mockLogger.info).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "memberships.stripe_gateway.get_checkout_session_succeeded",
					details: expect.objectContaining({
						sessionId: "cs_test_123",
						durationMs: expect.any(Number),
					}),
				}),
			);
		});

		it("extracts requestId from raw when top-level requestId missing", async () => {
			vi.mocked(mockStripe.checkout.sessions.retrieve).mockRejectedValue({
				statusCode: 500,
				message: "Server error",
				raw: { requestId: "req_from_raw" },
			} as unknown);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});

			await expect(
				gateway.getCheckoutSession(asStripeCheckoutSessionId("cs_test_123")),
			).rejects.toBeInstanceOf(StripeGatewayRequestFailedError);
		});

		it("returns null metadata fields when absent", async () => {
			const mockSession = {
				id: "cs_test_123",
				customer: null,
				customer_details: null,
				subscription: null,
				status: "open",
				metadata: {},
			};
			vi.mocked(mockStripe.checkout.sessions.retrieve).mockResolvedValue(
				mockSession as unknown as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = await gateway.getCheckoutSession(
				asStripeCheckoutSessionId("cs_test_123"),
			);

			expect(result?.metadata.inviteToken).toBeUndefined();
			expect(result?.metadata.tierId).toBeUndefined();
		});
	});

	describe("getSubscription edge cases", () => {
		it("returns null latestInvoiceId when latest_invoice is null", async () => {
			const now = Date.now() / 1000;
			const mockSubscription = {
				id: "sub_test_123",
				customer: "cus_test_123",
				status: "active",
				items: {
					data: [
						{
							current_period_start: now,
							current_period_end: now + 30 * 24 * 60 * 60,
						},
					],
				},
				trial_end: null,
				canceled_at: null,
				latest_invoice: null,
			};
			vi.mocked(mockStripe.subscriptions.retrieve).mockResolvedValue(
				mockSubscription as unknown as Stripe.Subscription,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = await gateway.getSubscription(
				asStripeSubscriptionId("sub_test_123"),
			);

			expect(result?.latestInvoiceId).toBeNull();
			expect(result?.trialEnd).toBeNull();
			expect(result?.canceledAt).toBeNull();
		});

		it("detects not-found via resource_missing code alone", async () => {
			vi.mocked(mockStripe.subscriptions.retrieve).mockRejectedValue({
				code: "resource_missing",
				message: "No such subscription",
			} as unknown);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = await gateway.getSubscription(
				asStripeSubscriptionId("sub_test_123"),
			);

			expect(result).toBeNull();
		});

		it("throws BillingPeriodMissingError when items array is empty", async () => {
			const mockSubscription = {
				id: "sub_test_123",
				customer: "cus_test_123",
				status: "active",
				items: { data: [] },
				trial_end: null,
				canceled_at: null,
				latest_invoice: null,
			};
			vi.mocked(mockStripe.subscriptions.retrieve).mockResolvedValue(
				mockSubscription as unknown as Stripe.Subscription,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});

			await expect(
				gateway.getSubscription(asStripeSubscriptionId("sub_test_123")),
			).rejects.toBeInstanceOf(StripeSubscriptionBillingPeriodMissingError);
		});
	});

	describe("getInvoice edge cases", () => {
		it("detects not-found via resource_missing code alone", async () => {
			vi.mocked(mockStripe.invoices.retrieve).mockRejectedValue({
				code: "resource_missing",
				message: "No such invoice",
			} as unknown);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = await gateway.getInvoice("in_test_123");

			expect(result).toBeNull();
		});

		it("defaults to draft for unrecognized status string", async () => {
			const mockInvoice = {
				id: "in_test_123",
				hosted_invoice_url: null,
				invoice_pdf: null,
				status: "some_future_status",
			};
			vi.mocked(mockStripe.invoices.retrieve).mockResolvedValue(
				mockInvoice as unknown as Stripe.Invoice,
			);

			const gateway = createStripeGateway({
				config: mockConfig,
				logger: mockLogger,
			});
			const result = await gateway.getInvoice("in_test_123");

			expect(result?.status).toBe("draft");
		});
	});

	describe("default logger", () => {
		it("uses default logger when none provided", async () => {
			vi.mocked(mockStripe.customers.create).mockResolvedValue({
				id: "cus_test_123",
			} as Stripe.Customer);
			const mockSession = {
				id: "cs_test_123",
				url: "https://checkout.stripe.com/session123",
				customer: null,
			};
			vi.mocked(mockStripe.checkout.sessions.create).mockResolvedValue(
				mockSession as Stripe.Checkout.Session,
			);

			const gateway = createStripeGateway({ config: mockConfig });
			const result = await gateway.createCheckoutSession({
				customerEmail: "test@example.com" as NormalizedEmail,
				stripePriceId: "price_test_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["stripePriceId"],
				trialDays: 14,
				successUrl: "https://example.com/success",
				cancelUrl: "https://example.com/cancel",
				expiresAtUnixSeconds: 1_769_990_400,
				metadata: {
					inviteToken: "token_123" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["inviteToken"],
					tierId: "standard" as Parameters<
						typeof gateway.createCheckoutSession
					>[0]["metadata"]["tierId"],
				},
				idempotencyKey: "idem_123" as Parameters<
					typeof gateway.createCheckoutSession
				>[0]["idempotencyKey"],
			});

			expect(result.id).toBe("cs_test_123");
		});
	});
});
