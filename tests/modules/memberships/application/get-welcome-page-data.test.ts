import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { UserId } from "@/modules/kernel/domain/ids";
import type { Logger } from "@/modules/kernel/observability";
import type {
	StripeCheckoutSession,
	StripeGateway,
} from "@/modules/memberships/application/ports/stripe-gateway";
import type { SubscriptionRepository } from "@/modules/memberships/application/ports/subscription-repository";
import {
	createGetWelcomePageData,
	type GetWelcomePageDataDependencies,
} from "@/modules/memberships/application/use-cases/get-welcome-page-data";
import type { ProcessCheckoutCompleted } from "@/modules/memberships/application/use-cases/process-checkout-completed";
import {
	CheckoutSessionNotFoundError,
	StripeGatewayRequestFailedError,
} from "@/modules/memberships/domain/errors";
import {
	asMembershipSubscriptionId,
	asMembershipTierId,
	asStripeCheckoutSessionId,
	asStripeCustomerId,
	asStripeSubscriptionId,
	type MembershipTierId,
} from "@/modules/memberships/domain/ids";
import type { MembershipSubscription } from "@/modules/memberships/domain/subscription";
import type { MembershipTier } from "@/modules/memberships/domain/tier";
import type { UserRepository } from "@/modules/users/application/ports/user-repository";
import type { User } from "@/modules/users/domain/user";

const createMockLogger = (): Logger => ({
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
	debug: vi.fn(),
	child: vi.fn().mockReturnThis(),
});

const createMockClock = (
	now: Date = new Date("2026-01-15T00:00:00Z"),
): Clock => ({
	now: vi.fn(() => now),
});

const createMockStripeGateway = (
	overrides: Partial<StripeGateway> = {},
): StripeGateway => ({
	createCheckoutSession: vi.fn(),
	getCheckoutSession: vi.fn(),
	getSubscription: vi.fn(),
	getInvoice: vi.fn(),
	expireCheckoutSession: vi.fn(),
	verifyWebhookSignature: vi.fn(),
	...overrides,
});

const createMockSubscriptionRepository = (
	subscription: MembershipSubscription | null = null,
): SubscriptionRepository => ({
	create: vi.fn(),
	getById: vi.fn(),
	getByStripeSubscriptionId: vi.fn().mockResolvedValue(subscription),
	getByUserId: vi.fn(),
	getActiveByEmail: vi.fn(),
	update: vi.fn(),
	list: vi.fn(),
});

const createMockUserRepository = (
	user: User | null = null,
): UserRepository => ({
	getByEmail: vi.fn(),
	getByPhone: vi.fn(),
	getById: vi.fn().mockResolvedValue(user),
	getCredentialsByEmail: vi.fn(),
	create: vi.fn(),
	update: vi.fn(),
	delete: vi.fn(),
	deleteByIdReturningUser: vi.fn(),
	countUsers: vi.fn(),
	listPaginated: vi.fn(),
});

const createMockProcessCheckoutCompleted = (
	result: ProcessCheckoutCompleted.Result = { success: true },
): ReturnType<
	typeof import("@/modules/memberships/application/use-cases/process-checkout-completed").createProcessCheckoutCompleted
> => vi.fn().mockResolvedValue(result);

const createMockTier = (
	tierId: MembershipTierId = asMembershipTierId("standard"),
): MembershipTier => ({
	id: tierId,
	name: "Standard",
	displayPrice: "$10",
	billingPeriod: "monthly",
	trialDays: 7,
	benefits: ["Priority support", "Exclusive content"],
	stripePriceId: "price_test_123" as MembershipTier["stripePriceId"],
});

const createMockSubscription = (
	overrides: Partial<MembershipSubscription> = {},
): MembershipSubscription => ({
	id: asMembershipSubscriptionId("sub_local_123"),
	userId: "user_123" as UserId,
	inviteId: null,
	stripeSubscriptionId: asStripeSubscriptionId("sub_stripe_123"),
	stripeCustomerId: asStripeCustomerId("cus_123"),
	stripeInvoiceId: null,
	stripeInvoiceUrl: "https://invoice.stripe.com/test",
	status: "active",
	tierId: asMembershipTierId("standard"),
	currentPeriodStart: new Date("2026-01-01"),
	currentPeriodEnd: new Date("2026-02-01"),
	trialEnd: new Date("2026-01-08"),
	canceledAt: null,
	createdAt: new Date("2026-01-01"),
	updatedAt: new Date("2026-01-01"),
	...overrides,
});

const createMockUser = (overrides: Partial<User> = {}): User => ({
	id: "user_123" as UserId,
	name: "Member",
	email: "member@example.com",
	phone: "+14155551234",
	kind: "internal",
	status: "active",
	...overrides,
});

const createMockCheckoutSession = (
	overrides: Partial<StripeCheckoutSession> = {},
): StripeCheckoutSession => ({
	id: asStripeCheckoutSessionId("cs_test_123"),
	customerId: asStripeCustomerId("cus_123"),
	customerEmail: "member@example.com",
	customerPhone: "+14155551234",
	subscriptionId: asStripeSubscriptionId("sub_stripe_123"),
	status: "complete",
	metadata: {
		inviteToken: "token_123",
		tierId: "standard",
	},
	...overrides,
});

describe("get-welcome-page-data", () => {
	let mockLogger: Logger;
	let mockClock: Clock;

	beforeEach(() => {
		vi.resetAllMocks();
		mockLogger = createMockLogger();
		mockClock = createMockClock();
	});

	const createDependencies = (
		overrides: Partial<GetWelcomePageDataDependencies> = {},
	): GetWelcomePageDataDependencies => ({
		stripeGateway: createMockStripeGateway(),
		subscriptionRepository: createMockSubscriptionRepository(),
		userRepository: createMockUserRepository(),
		processCheckoutCompleted: createMockProcessCheckoutCompleted(),
		clock: mockClock,
		logger: mockLogger,
		getTierById: vi.fn().mockResolvedValue(createMockTier()),
		whatsappQrCodeUrl: "https://example.com/qr.png",
		whatsappRedirectUrl: "https://example.com/whatsapp",
		...overrides,
	});

	describe("session not found", () => {
		it("throws CheckoutSessionNotFoundError when session is null", async () => {
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi.fn().mockResolvedValue(null),
			});
			const deps = createDependencies({ stripeGateway });

			const getWelcomePageData = createGetWelcomePageData(deps);

			await expect(
				getWelcomePageData({ sessionId: "cs_test_123" }),
			).rejects.toBeInstanceOf(CheckoutSessionNotFoundError);
		});
	});

	describe("session status handling", () => {
		it("returns error status when session is expired", async () => {
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi
					.fn()
					.mockResolvedValue(createMockCheckoutSession({ status: "expired" })),
			});
			const deps = createDependencies({ stripeGateway });

			const getWelcomePageData = createGetWelcomePageData(deps);
			const result = await getWelcomePageData({ sessionId: "cs_test_123" });

			expect(result.status).toBe("error");
			if (result.status === "error") {
				expect(result.error).toBe("Checkout session expired");
			}
		});

		it("returns processing status when session is open", async () => {
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi
					.fn()
					.mockResolvedValue(createMockCheckoutSession({ status: "open" })),
			});
			const deps = createDependencies({ stripeGateway });

			const getWelcomePageData = createGetWelcomePageData(deps);
			const result = await getWelcomePageData({ sessionId: "cs_test_123" });

			expect(result.status).toBe("processing");
		});
	});

	describe("subscription already exists", () => {
		it("returns ready status when subscription exists", async () => {
			const subscription = createMockSubscription();
			const user = createMockUser();
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi
					.fn()
					.mockResolvedValue(createMockCheckoutSession()),
			});
			const subscriptionRepository =
				createMockSubscriptionRepository(subscription);
			const userRepository = createMockUserRepository(user);
			const deps = createDependencies({
				stripeGateway,
				subscriptionRepository,
				userRepository,
			});

			const getWelcomePageData = createGetWelcomePageData(deps);
			const result = await getWelcomePageData({ sessionId: "cs_test_123" });

			expect(result.status).toBe("ready");
			if (result.status === "ready") {
				expect(result.data.userEmail).toBe("member@example.com");
				expect(result.data.tierName).toBe("Standard");
			}
		});

		it("returns null when user is not found", async () => {
			const subscription = createMockSubscription();
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi
					.fn()
					.mockResolvedValue(createMockCheckoutSession()),
			});
			const subscriptionRepository =
				createMockSubscriptionRepository(subscription);
			const userRepository = createMockUserRepository(null);
			const processCheckoutCompleted = createMockProcessCheckoutCompleted({
				success: false,
				reason: "transaction_failed",
			});
			const deps = createDependencies({
				stripeGateway,
				subscriptionRepository,
				userRepository,
				processCheckoutCompleted,
			});

			const getWelcomePageData = createGetWelcomePageData(deps);
			const result = await getWelcomePageData({ sessionId: "cs_test_123" });

			expect(result.status).toBe("error");
		});

		it("returns null when tier is not found", async () => {
			const subscription = createMockSubscription();
			const user = createMockUser();
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi
					.fn()
					.mockResolvedValue(createMockCheckoutSession()),
			});
			const subscriptionRepository =
				createMockSubscriptionRepository(subscription);
			const userRepository = createMockUserRepository(user);
			const processCheckoutCompleted = createMockProcessCheckoutCompleted({
				success: false,
				reason: "transaction_failed",
			});
			const deps = createDependencies({
				stripeGateway,
				subscriptionRepository,
				userRepository,
				getTierById: vi.fn().mockResolvedValue(null),
				processCheckoutCompleted,
			});

			const getWelcomePageData = createGetWelcomePageData(deps);
			const result = await getWelcomePageData({ sessionId: "cs_test_123" });

			expect(result.status).toBe("error");
		});
	});

	describe("processCheckoutCompleted", () => {
		it("processes checkout when subscription does not exist", async () => {
			const processCheckoutCompleted = createMockProcessCheckoutCompleted({
				success: true,
			});
			const user = createMockUser();
			const subscription = createMockSubscription();
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi
					.fn()
					.mockResolvedValue(createMockCheckoutSession()),
			});
			const subscriptionRepository = {
				...createMockSubscriptionRepository(null),
				getByStripeSubscriptionId: vi
					.fn()
					.mockResolvedValueOnce(null)
					.mockResolvedValueOnce(subscription),
			};
			const userRepository = createMockUserRepository(user);
			const deps = createDependencies({
				stripeGateway,
				subscriptionRepository,
				userRepository,
				processCheckoutCompleted,
			});

			const getWelcomePageData = createGetWelcomePageData(deps);
			const result = await getWelcomePageData({ sessionId: "cs_test_123" });

			expect(processCheckoutCompleted).toHaveBeenCalledWith({
				sessionId: "cs_test_123",
			});
			expect(result.status).toBe("ready");
		});

		it("returns error when processCheckoutCompleted fails", async () => {
			const processCheckoutCompleted = createMockProcessCheckoutCompleted({
				success: false,
				reason: "transaction_failed",
			});
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi
					.fn()
					.mockResolvedValue(createMockCheckoutSession()),
			});
			const subscriptionRepository = createMockSubscriptionRepository(null);
			const deps = createDependencies({
				stripeGateway,
				subscriptionRepository,
				processCheckoutCompleted,
			});

			const getWelcomePageData = createGetWelcomePageData(deps);
			const result = await getWelcomePageData({ sessionId: "cs_test_123" });

			expect(result.status).toBe("error");
			if (result.status === "error") {
				expect(result.error).toBe("Failed to process checkout");
			}
		});

		it("returns processing when subscription still not found after processing", async () => {
			const processCheckoutCompleted = createMockProcessCheckoutCompleted({
				success: true,
			});
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi
					.fn()
					.mockResolvedValue(createMockCheckoutSession()),
			});
			const subscriptionRepository = createMockSubscriptionRepository(null);
			const deps = createDependencies({
				stripeGateway,
				subscriptionRepository,
				processCheckoutCompleted,
			});

			const getWelcomePageData = createGetWelcomePageData(deps);
			const result = await getWelcomePageData({ sessionId: "cs_test_123" });

			expect(result.status).toBe("processing");
		});
	});

	describe("whatsapp QR code", () => {
		it("uses configured QR and redirect URLs when subscription is ready", async () => {
			const subscription = createMockSubscription();
			const user = createMockUser();
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi
					.fn()
					.mockResolvedValue(createMockCheckoutSession()),
			});
			const subscriptionRepository =
				createMockSubscriptionRepository(subscription);
			const userRepository = createMockUserRepository(user);
			const deps = createDependencies({
				stripeGateway,
				subscriptionRepository,
				userRepository,
				whatsappQrCodeUrl: "https://example.com/qr-custom.png",
				whatsappRedirectUrl: "https://example.com/whatsapp-custom",
			});

			const getWelcomePageData = createGetWelcomePageData(deps);
			const result = await getWelcomePageData({ sessionId: "cs_test_123" });

			expect(result.status).toBe("ready");
			if (result.status === "ready") {
				expect(result.data.whatsappQrImageUrl).toBe(
					"https://example.com/qr-custom.png",
				);
				expect(result.data.whatsappUrl).toBe(
					"https://example.com/whatsapp-custom",
				);
			}
		});
	});

	describe("welcome data construction", () => {
		it("extracts username from email", async () => {
			const subscription = createMockSubscription();
			const user = createMockUser({ email: "john.doe@example.com" });
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi
					.fn()
					.mockResolvedValue(createMockCheckoutSession()),
			});
			const subscriptionRepository =
				createMockSubscriptionRepository(subscription);
			const userRepository = createMockUserRepository(user);
			const deps = createDependencies({
				stripeGateway,
				subscriptionRepository,
				userRepository,
			});

			const getWelcomePageData = createGetWelcomePageData(deps);
			const result = await getWelcomePageData({ sessionId: "cs_test_123" });

			expect(result.status).toBe("ready");
			if (result.status === "ready") {
				expect(result.data.userName).toBe("john.doe");
			}
		});

		it("includes tier benefits", async () => {
			const subscription = createMockSubscription();
			const user = createMockUser();
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi
					.fn()
					.mockResolvedValue(createMockCheckoutSession()),
			});
			const subscriptionRepository =
				createMockSubscriptionRepository(subscription);
			const userRepository = createMockUserRepository(user);
			const deps = createDependencies({
				stripeGateway,
				subscriptionRepository,
				userRepository,
			});

			const getWelcomePageData = createGetWelcomePageData(deps);
			const result = await getWelcomePageData({ sessionId: "cs_test_123" });

			expect(result.status).toBe("ready");
			if (result.status === "ready") {
				expect(result.data.tierBenefits).toEqual([
					"Priority support",
					"Exclusive content",
				]);
			}
		});

		it("includes receipt URL from subscription", async () => {
			const subscription = createMockSubscription({
				stripeInvoiceUrl: "https://invoice.stripe.com/custom",
			});
			const user = createMockUser();
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi
					.fn()
					.mockResolvedValue(createMockCheckoutSession()),
			});
			const subscriptionRepository =
				createMockSubscriptionRepository(subscription);
			const userRepository = createMockUserRepository(user);
			const deps = createDependencies({
				stripeGateway,
				subscriptionRepository,
				userRepository,
			});

			const getWelcomePageData = createGetWelcomePageData(deps);
			const result = await getWelcomePageData({ sessionId: "cs_test_123" });

			expect(result.status).toBe("ready");
			if (result.status === "ready") {
				expect(result.data.receiptUrl).toBe(
					"https://invoice.stripe.com/custom",
				);
			}
		});

		it("handles subscription without trial end", async () => {
			const subscription = createMockSubscription({ trialEnd: null });
			const user = createMockUser();
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi
					.fn()
					.mockResolvedValue(createMockCheckoutSession()),
			});
			const subscriptionRepository =
				createMockSubscriptionRepository(subscription);
			const userRepository = createMockUserRepository(user);
			const deps = createDependencies({
				stripeGateway,
				subscriptionRepository,
				userRepository,
			});

			const getWelcomePageData = createGetWelcomePageData(deps);
			const result = await getWelcomePageData({ sessionId: "cs_test_123" });

			expect(result.status).toBe("ready");
			if (result.status === "ready") {
				expect(result.data.trialEndDate).toBeNull();
			}
		});
	});

	describe("session without subscriptionId", () => {
		it("triggers processCheckoutCompleted when session has no subscriptionId", async () => {
			const processCheckoutCompleted = createMockProcessCheckoutCompleted({
				success: true,
			});
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi
					.fn()
					.mockResolvedValue(
						createMockCheckoutSession({ subscriptionId: null }),
					),
			});
			const deps = createDependencies({
				stripeGateway,
				processCheckoutCompleted,
			});

			const getWelcomePageData = createGetWelcomePageData(deps);
			const result = await getWelcomePageData({ sessionId: "cs_test_123" });

			expect(processCheckoutCompleted).toHaveBeenCalled();
			expect(result.status).toBe("processing");
		});
	});

	describe("default logger", () => {
		it("uses default logger when not provided", async () => {
			const subscription = createMockSubscription();
			const user = createMockUser();
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi
					.fn()
					.mockResolvedValue(createMockCheckoutSession()),
			});
			const subscriptionRepository =
				createMockSubscriptionRepository(subscription);
			const userRepository = createMockUserRepository(user);
			const deps = createDependencies({
				stripeGateway,
				subscriptionRepository,
				userRepository,
				logger: undefined,
			});

			const getWelcomePageData = createGetWelcomePageData(deps);
			const result = await getWelcomePageData({ sessionId: "cs_test_123" });

			expect(result.status).toBe("ready");
		});
	});

	describe("resolveCheckoutSession error handling", () => {
		it("returns processing on transient Stripe error (500)", async () => {
			const transientError = new StripeGatewayRequestFailedError({
				operation: "checkout.sessions.retrieve",
				message: "Internal server error",
				statusCode: 500,
			});
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi.fn().mockRejectedValue(transientError),
			});
			const deps = createDependencies({ stripeGateway });

			const getWelcomePageData = createGetWelcomePageData(deps);
			const result = await getWelcomePageData({ sessionId: "cs_test_123" });

			expect(result.status).toBe("processing");
			expect(mockLogger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "memberships.get_welcome_page_data.stripe_unavailable",
				}),
			);
		});

		it("returns processing on transient Stripe error (429 rate limit)", async () => {
			const rateLimitError = new StripeGatewayRequestFailedError({
				operation: "checkout.sessions.retrieve",
				message: "Rate limited",
				statusCode: 429,
			});
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi.fn().mockRejectedValue(rateLimitError),
			});
			const deps = createDependencies({ stripeGateway });

			const getWelcomePageData = createGetWelcomePageData(deps);
			const result = await getWelcomePageData({ sessionId: "cs_test_123" });

			expect(result.status).toBe("processing");
		});

		it("rethrows non-transient StripeGatewayRequestFailedError", async () => {
			const nonTransientError = new StripeGatewayRequestFailedError({
				operation: "checkout.sessions.retrieve",
				message: "Invalid request",
				statusCode: 400,
			});
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi.fn().mockRejectedValue(nonTransientError),
			});
			const deps = createDependencies({ stripeGateway });

			const getWelcomePageData = createGetWelcomePageData(deps);

			await expect(
				getWelcomePageData({ sessionId: "cs_test_123" }),
			).rejects.toBe(nonTransientError);
		});

		it("rethrows non-StripeGatewayRequestFailedError", async () => {
			const genericError = new Error("unexpected failure");
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi.fn().mockRejectedValue(genericError),
			});
			const deps = createDependencies({ stripeGateway });

			const getWelcomePageData = createGetWelcomePageData(deps);

			await expect(
				getWelcomePageData({ sessionId: "cs_test_123" }),
			).rejects.toBe(genericError);
		});
	});

	describe("runCheckoutProcessing error handling", () => {
		it("returns processing on transient Stripe error during checkout processing", async () => {
			const transientError = new StripeGatewayRequestFailedError({
				operation: "subscriptions.retrieve",
				message: "Service unavailable",
				statusCode: 502,
			});
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi
					.fn()
					.mockResolvedValue(createMockCheckoutSession()),
			});
			const subscriptionRepository = createMockSubscriptionRepository(null);
			const processCheckoutCompleted = vi
				.fn()
				.mockRejectedValue(transientError);
			const deps = createDependencies({
				stripeGateway,
				subscriptionRepository,
				processCheckoutCompleted,
			});

			const getWelcomePageData = createGetWelcomePageData(deps);
			const result = await getWelcomePageData({ sessionId: "cs_test_123" });

			expect(result.status).toBe("processing");
			expect(mockLogger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "memberships.get_welcome_page_data.process_checkout_failed",
				}),
			);
		});

		it("rethrows non-transient StripeGatewayRequestFailedError during checkout processing", async () => {
			const nonTransientError = new StripeGatewayRequestFailedError({
				operation: "subscriptions.retrieve",
				message: "Bad request",
				statusCode: 400,
			});
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi
					.fn()
					.mockResolvedValue(createMockCheckoutSession()),
			});
			const subscriptionRepository = createMockSubscriptionRepository(null);
			const processCheckoutCompleted = vi
				.fn()
				.mockRejectedValue(nonTransientError);
			const deps = createDependencies({
				stripeGateway,
				subscriptionRepository,
				processCheckoutCompleted,
			});

			const getWelcomePageData = createGetWelcomePageData(deps);

			await expect(
				getWelcomePageData({ sessionId: "cs_test_123" }),
			).rejects.toBe(nonTransientError);
		});

		it("rethrows non-StripeGatewayRequestFailedError during checkout processing", async () => {
			const genericError = new Error("unexpected processing failure");
			const stripeGateway = createMockStripeGateway({
				getCheckoutSession: vi
					.fn()
					.mockResolvedValue(createMockCheckoutSession()),
			});
			const subscriptionRepository = createMockSubscriptionRepository(null);
			const processCheckoutCompleted = vi.fn().mockRejectedValue(genericError);
			const deps = createDependencies({
				stripeGateway,
				subscriptionRepository,
				processCheckoutCompleted,
			});

			const getWelcomePageData = createGetWelcomePageData(deps);

			await expect(
				getWelcomePageData({ sessionId: "cs_test_123" }),
			).rejects.toBe(genericError);
		});
	});
});
