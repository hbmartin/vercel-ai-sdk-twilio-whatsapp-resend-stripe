import { describe, expect, it, vi } from "vitest";
import type { Logger } from "@/modules/kernel/observability";
import type {
	StripeGateway,
	StripeSubscription,
} from "@/modules/memberships/application/ports/stripe-gateway";
import type { SubscriptionRepository } from "@/modules/memberships/application/ports/subscription-repository";
import {
	createSyncSubscriptionStatus,
	type SyncSubscriptionStatusDependencies,
} from "@/modules/memberships/application/use-cases/sync-subscription-status";
import {
	StripeSubscriptionBillingPeriodMissingError,
	StripeSubscriptionCustomerMissingError,
} from "@/modules/memberships/domain/errors";
import {
	asMembershipSubscriptionId,
	asMembershipTierId,
	asStripeCustomerId,
	asStripeSubscriptionId,
} from "@/modules/memberships/domain/ids";
import type { MembershipSubscription } from "@/modules/memberships/domain/subscription";

const buildLogger = (): Logger => ({
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
	debug: vi.fn(),
	child: vi.fn().mockReturnThis(),
});

const buildStripeGateway = (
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

const buildSubscriptionRepository = (
	overrides: Partial<SubscriptionRepository> = {},
): SubscriptionRepository => ({
	create: vi.fn(),
	getById: vi.fn().mockResolvedValue(null),
	getByStripeSubscriptionId: vi.fn().mockResolvedValue(null),
	getByUserId: vi.fn().mockResolvedValue(null),
	getActiveByEmail: vi.fn().mockResolvedValue(null),
	update: vi.fn().mockResolvedValue(null),
	list: vi.fn().mockResolvedValue({ subscriptions: [], total: 0 }),
	...overrides,
});

const buildLocalSubscription = (
	overrides: Partial<MembershipSubscription> = {},
): MembershipSubscription => ({
	id: asMembershipSubscriptionId("sub-local-1"),
	userId: "user-1",
	inviteId: null,
	stripeSubscriptionId: asStripeSubscriptionId("sub_test_123"),
	stripeCustomerId: asStripeCustomerId("cus_test_123"),
	stripeInvoiceId: null,
	stripeInvoiceUrl: null,
	status: "active",
	tierId: asMembershipTierId("tier_basic"),
	currentPeriodStart: new Date("2026-01-01T00:00:00Z"),
	currentPeriodEnd: new Date("2026-02-01T00:00:00Z"),
	trialEnd: null,
	canceledAt: null,
	createdAt: new Date("2026-01-01T00:00:00Z"),
	updatedAt: new Date("2026-01-01T00:00:00Z"),
	...overrides,
});

const buildStripeSubscription = (
	overrides: Partial<StripeSubscription> = {},
): StripeSubscription => ({
	id: asStripeSubscriptionId("sub_test_123"),
	customerId: asStripeCustomerId("cus_test_123"),
	status: "active",
	currentPeriodStart: new Date("2026-01-01T00:00:00Z"),
	currentPeriodEnd: new Date("2026-02-01T00:00:00Z"),
	trialEnd: null,
	canceledAt: null,
	latestInvoiceId: null,
	...overrides,
});

const buildDependencies = (
	overrides: Partial<SyncSubscriptionStatusDependencies> = {},
): SyncSubscriptionStatusDependencies => ({
	subscriptionRepository: buildSubscriptionRepository(),
	stripeGateway: buildStripeGateway(),
	logger: buildLogger(),
	...overrides,
});

describe("sync subscription status", () => {
	it("returns updated false when local subscription is not found", async () => {
		const subscriptionRepository = buildSubscriptionRepository({
			getByStripeSubscriptionId: vi.fn().mockResolvedValue(null),
		});
		const stripeGateway = buildStripeGateway();
		const logger = buildLogger();
		const dependencies = buildDependencies({
			subscriptionRepository,
			stripeGateway,
			logger,
		});

		const syncSubscriptionStatus = createSyncSubscriptionStatus(dependencies);
		const result = await syncSubscriptionStatus({
			stripeSubscriptionId: asStripeSubscriptionId("sub_test_123"),
		});

		expect(result.updated).toBe(false);
		expect(stripeGateway.getSubscription).not.toHaveBeenCalled();
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.sync_subscription.subscription_not_found",
			}),
		);
	});

	it("returns updated false when Stripe subscription is not found", async () => {
		const localSubscription = buildLocalSubscription();
		const subscriptionRepository = buildSubscriptionRepository({
			getByStripeSubscriptionId: vi.fn().mockResolvedValue(localSubscription),
		});
		const stripeGateway = buildStripeGateway({
			getSubscription: vi.fn().mockResolvedValue(null),
		});
		const logger = buildLogger();
		const dependencies = buildDependencies({
			subscriptionRepository,
			stripeGateway,
			logger,
		});

		const syncSubscriptionStatus = createSyncSubscriptionStatus(dependencies);
		const result = await syncSubscriptionStatus({
			stripeSubscriptionId: asStripeSubscriptionId("sub_test_123"),
		});

		expect(result.updated).toBe(false);
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.sync_subscription.stripe_subscription_not_found",
			}),
		);
	});

	it("returns updated false and logs error when getSubscription throws StripeSubscriptionCustomerMissingError", async () => {
		const localSubscription = buildLocalSubscription();
		const subscriptionRepository = buildSubscriptionRepository({
			getByStripeSubscriptionId: vi.fn().mockResolvedValue(localSubscription),
		});
		const stripeGateway = buildStripeGateway({
			getSubscription: vi
				.fn()
				.mockRejectedValue(
					new StripeSubscriptionCustomerMissingError(
						asStripeSubscriptionId("sub_test_123"),
					),
				),
		});
		const logger = buildLogger();
		const dependencies = buildDependencies({
			subscriptionRepository,
			stripeGateway,
			logger,
		});

		const syncSubscriptionStatus = createSyncSubscriptionStatus(dependencies);
		const result = await syncSubscriptionStatus({
			stripeSubscriptionId: asStripeSubscriptionId("sub_test_123"),
		});

		expect(result.updated).toBe(false);
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.sync_subscription.stripe_subscription_data_error",
			}),
		);
		expect(subscriptionRepository.update).not.toHaveBeenCalled();
	});

	it("returns updated false and logs error when getSubscription throws StripeSubscriptionBillingPeriodMissingError", async () => {
		const localSubscription = buildLocalSubscription();
		const subscriptionRepository = buildSubscriptionRepository({
			getByStripeSubscriptionId: vi.fn().mockResolvedValue(localSubscription),
		});
		const stripeGateway = buildStripeGateway({
			getSubscription: vi
				.fn()
				.mockRejectedValue(
					new StripeSubscriptionBillingPeriodMissingError(
						asStripeSubscriptionId("sub_test_123"),
						undefined,
						undefined,
					),
				),
		});
		const logger = buildLogger();
		const dependencies = buildDependencies({
			subscriptionRepository,
			stripeGateway,
			logger,
		});

		const syncSubscriptionStatus = createSyncSubscriptionStatus(dependencies);
		const result = await syncSubscriptionStatus({
			stripeSubscriptionId: asStripeSubscriptionId("sub_test_123"),
		});

		expect(result.updated).toBe(false);
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.sync_subscription.stripe_subscription_data_error",
			}),
		);
		expect(subscriptionRepository.update).not.toHaveBeenCalled();
	});

	it("re-throws unexpected errors from getSubscription", async () => {
		const localSubscription = buildLocalSubscription();
		const subscriptionRepository = buildSubscriptionRepository({
			getByStripeSubscriptionId: vi.fn().mockResolvedValue(localSubscription),
		});
		const unexpectedError = new Error("Network error");
		const stripeGateway = buildStripeGateway({
			getSubscription: vi.fn().mockRejectedValue(unexpectedError),
		});
		const dependencies = buildDependencies({
			subscriptionRepository,
			stripeGateway,
		});

		const syncSubscriptionStatus = createSyncSubscriptionStatus(dependencies);

		await expect(
			syncSubscriptionStatus({
				stripeSubscriptionId: asStripeSubscriptionId("sub_test_123"),
			}),
		).rejects.toThrow("Network error");
	});

	it("returns updated false when status and period are unchanged", async () => {
		const localSubscription = buildLocalSubscription();
		const stripeSubscription = buildStripeSubscription();
		const subscriptionRepository = buildSubscriptionRepository({
			getByStripeSubscriptionId: vi.fn().mockResolvedValue(localSubscription),
		});
		const stripeGateway = buildStripeGateway({
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
		});
		const logger = buildLogger();
		const dependencies = buildDependencies({
			subscriptionRepository,
			stripeGateway,
			logger,
		});

		const syncSubscriptionStatus = createSyncSubscriptionStatus(dependencies);
		const result = await syncSubscriptionStatus({
			stripeSubscriptionId: asStripeSubscriptionId("sub_test_123"),
		});

		expect(result.updated).toBe(false);
		expect(result.previousStatus).toBe("active");
		expect(result.newStatus).toBe("active");
		expect(subscriptionRepository.update).not.toHaveBeenCalled();
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.sync_subscription.no_change",
			}),
		);
	});

	it("updates period when status is unchanged but period dates changed", async () => {
		const localSubscription = buildLocalSubscription();
		const stripeSubscription = buildStripeSubscription({
			currentPeriodStart: new Date("2026-02-01T00:00:00Z"),
			currentPeriodEnd: new Date("2026-03-01T00:00:00Z"),
		});
		const subscriptionRepository = buildSubscriptionRepository({
			getByStripeSubscriptionId: vi.fn().mockResolvedValue(localSubscription),
		});
		const stripeGateway = buildStripeGateway({
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
		});
		const logger = buildLogger();
		const dependencies = buildDependencies({
			subscriptionRepository,
			stripeGateway,
			logger,
		});

		const syncSubscriptionStatus = createSyncSubscriptionStatus(dependencies);
		const result = await syncSubscriptionStatus({
			stripeSubscriptionId: asStripeSubscriptionId("sub_test_123"),
		});

		expect(result.updated).toBe(true);
		expect(result.previousStatus).toBe("active");
		expect(result.newStatus).toBe("active");
		expect(subscriptionRepository.update).toHaveBeenCalledWith(
			localSubscription.id,
			expect.objectContaining({
				currentPeriodStart: stripeSubscription.currentPeriodStart,
				currentPeriodEnd: stripeSubscription.currentPeriodEnd,
			}),
		);
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.sync_subscription.period_updated",
			}),
		);
	});

	it("updates status and period when status changes", async () => {
		const localSubscription = buildLocalSubscription();
		const stripeSubscription = buildStripeSubscription({
			status: "canceled",
			canceledAt: new Date("2026-01-15T00:00:00Z"),
		});
		const subscriptionRepository = buildSubscriptionRepository({
			getByStripeSubscriptionId: vi.fn().mockResolvedValue(localSubscription),
		});
		const stripeGateway = buildStripeGateway({
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
		});
		const logger = buildLogger();
		const dependencies = buildDependencies({
			subscriptionRepository,
			stripeGateway,
			logger,
		});

		const syncSubscriptionStatus = createSyncSubscriptionStatus(dependencies);
		const result = await syncSubscriptionStatus({
			stripeSubscriptionId: asStripeSubscriptionId("sub_test_123"),
		});

		expect(result.updated).toBe(true);
		expect(result.previousStatus).toBe("active");
		expect(result.newStatus).toBe("canceled");
		expect(subscriptionRepository.update).toHaveBeenCalledWith(
			localSubscription.id,
			expect.objectContaining({
				status: "canceled",
				canceledAt: stripeSubscription.canceledAt,
			}),
		);
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.sync_subscription.status_updated",
			}),
		);
	});
});
