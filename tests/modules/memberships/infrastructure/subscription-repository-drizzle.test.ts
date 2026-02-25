import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import type { NormalizedEmail } from "@/modules/kernel";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { asUserId, type UserId } from "@/modules/kernel/domain/ids";
import { user } from "@/modules/kernel/infrastructure/db/schema";
import type { Logger } from "@/modules/kernel/observability";
import {
	asMembershipSubscriptionId,
	asMembershipTierId,
	asStripeCustomerId,
	asStripeSubscriptionId,
} from "@/modules/memberships/domain/ids";
import { createSubscriptionRepository } from "@/modules/memberships/infrastructure/drizzle/subscription-repository-drizzle";
import type { PgliteTestDatabase } from "@/tests/support/pglite-test-db";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

const buildLogger = (): Logger => ({
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
	debug: vi.fn(),
	child: vi.fn().mockReturnThis(),
});

describe("SubscriptionRepositoryDrizzle", () => {
	let testDb: PgliteTestDatabase;
	let testUserId: UserId;
	let testUserId2: UserId;

	beforeAll(async () => {
		testDb = await createPgliteTestDatabase();
	});

	afterAll(async () => {
		await testDb.close();
	});

	beforeEach(async () => {
		await testDb.reset();

		const [user1] = await testDb.db
			.insert(user)
			.values({
				email: "test@example.com",
				phone: "+15551234567",
				name: "Test User",
				kind: "internal",
				password: "hashed-password",
			})
			.returning();
		testUserId = asUserId(user1.id);

		const [user2] = await testDb.db
			.insert(user)
			.values({
				email: "test2@example.com",
				phone: "+15559876543",
				name: "Test User 2",
				kind: "internal",
				password: "hashed-password-2",
			})
			.returning();
		testUserId2 = asUserId(user2.id);
	});

	describe("create", () => {
		it("creates a subscription with required fields", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });

			const subscription = await repository.create({
				id: asMembershipSubscriptionId("sub-local-123"),
				userId: testUserId,
				stripeSubscriptionId: asStripeSubscriptionId("sub_stripe123"),
				stripeCustomerId: asStripeCustomerId("cus_test123"),
				status: "active",
				tierId: asMembershipTierId("standard"),
			});

			expect(subscription.id).toBe("sub-local-123");
			expect(subscription.userId).toBe(testUserId);
			expect(subscription.status).toBe("active");
			expect(subscription.tierId).toBe("standard");
		});

		it("creates a subscription with all optional fields", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });
			const now = new Date();
			const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

			const subscription = await repository.create({
				id: asMembershipSubscriptionId("sub-local-456"),
				userId: testUserId,
				stripeSubscriptionId: asStripeSubscriptionId("sub_stripe456"),
				stripeCustomerId: asStripeCustomerId("cus_test456"),
				stripeInvoiceId: "in_test123",
				stripeInvoiceUrl: "https://stripe.com/invoice/123",
				status: "trialing",
				tierId: asMembershipTierId("premium"),
				currentPeriodStart: now,
				currentPeriodEnd: periodEnd,
				trialEnd: periodEnd,
			});

			expect(subscription.stripeInvoiceId).toBe("in_test123");
			expect(subscription.stripeInvoiceUrl).toBe(
				"https://stripe.com/invoice/123",
			);
			expect(subscription.status).toBe("trialing");
			expect(subscription.trialEnd).toEqual(periodEnd);
		});
	});

	describe("getById", () => {
		it("returns subscription when found", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });
			const subId = asMembershipSubscriptionId("sub-get-by-id");

			await repository.create({
				id: subId,
				userId: testUserId,
				stripeSubscriptionId: asStripeSubscriptionId("sub_stripe789"),
				stripeCustomerId: asStripeCustomerId("cus_test789"),
				status: "active",
				tierId: asMembershipTierId("standard"),
			});

			const found = await repository.getById(subId);

			expect(found).not.toBeNull();
			expect(found?.id).toBe(subId);
		});

		it("returns null when subscription not found", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });

			const found = await repository.getById(
				asMembershipSubscriptionId("nonexistent"),
			);

			expect(found).toBeNull();
		});
	});

	describe("getByStripeSubscriptionId", () => {
		it("returns subscription by stripe subscription id", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });
			const stripeSubId = asStripeSubscriptionId("sub_unique123");

			await repository.create({
				id: asMembershipSubscriptionId("sub-stripe-lookup"),
				userId: testUserId,
				stripeSubscriptionId: stripeSubId,
				stripeCustomerId: asStripeCustomerId("cus_test111"),
				status: "active",
				tierId: asMembershipTierId("standard"),
			});

			const found = await repository.getByStripeSubscriptionId(stripeSubId);

			expect(found).not.toBeNull();
			expect(found?.stripeSubscriptionId).toBe(stripeSubId);
		});

		it("returns null when stripe subscription id not found", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });

			const found = await repository.getByStripeSubscriptionId(
				asStripeSubscriptionId("sub_nonexistent"),
			);

			expect(found).toBeNull();
		});
	});

	describe("getByUserId", () => {
		it("returns subscription by user id", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });

			await repository.create({
				id: asMembershipSubscriptionId("sub-user-lookup"),
				userId: testUserId,
				stripeSubscriptionId: asStripeSubscriptionId("sub_user111"),
				stripeCustomerId: asStripeCustomerId("cus_user111"),
				status: "active",
				tierId: asMembershipTierId("standard"),
			});

			const found = await repository.getByUserId(testUserId);

			expect(found).not.toBeNull();
			expect(found?.userId).toBe(testUserId);
		});

		it("returns the most recently created subscription when user has multiple", async () => {
			let time = new Date("2024-01-01T00:00:00Z").getTime();
			const advancingClock: Clock = {
				now: () => {
					time += 60_000;
					return new Date(time);
				},
			};
			const repository = createSubscriptionRepository({
				db: testDb.db,
				clock: advancingClock,
			});

			await repository.create({
				id: asMembershipSubscriptionId("sub-user-older"),
				userId: testUserId,
				stripeSubscriptionId: asStripeSubscriptionId("sub_user_older"),
				stripeCustomerId: asStripeCustomerId("cus_old_111"),
				status: "canceled",
				tierId: asMembershipTierId("standard"),
			});

			await repository.create({
				id: asMembershipSubscriptionId("sub-user-newer"),
				userId: testUserId,
				stripeSubscriptionId: asStripeSubscriptionId("sub_user_newer"),
				stripeCustomerId: asStripeCustomerId("cus_new_222"),
				status: "active",
				tierId: asMembershipTierId("standard"),
			});

			const found = await repository.getByUserId(testUserId);

			expect(found).not.toBeNull();
			expect(found?.id).toBe("sub-user-newer");
			expect(found?.stripeCustomerId).toBe("cus_new_222");
		});

		it("returns null when user has no subscription", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });

			const found = await repository.getByUserId(testUserId);

			expect(found).toBeNull();
		});
	});

	describe("getActiveByEmail", () => {
		it("returns active subscription by email", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });

			await repository.create({
				id: asMembershipSubscriptionId("sub-active-email"),
				userId: testUserId,
				stripeSubscriptionId: asStripeSubscriptionId("sub_active111"),
				stripeCustomerId: asStripeCustomerId("cus_active111"),
				status: "active",
				tierId: asMembershipTierId("standard"),
			});

			const found = await repository.getActiveByEmail(
				"test@example.com" as NormalizedEmail,
			);

			expect(found).not.toBeNull();
			expect(found?.status).toBe("active");
		});

		it("returns trialing subscription by email", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });

			await repository.create({
				id: asMembershipSubscriptionId("sub-trialing-email"),
				userId: testUserId,
				stripeSubscriptionId: asStripeSubscriptionId("sub_trial111"),
				stripeCustomerId: asStripeCustomerId("cus_trial111"),
				status: "trialing",
				tierId: asMembershipTierId("standard"),
			});

			const found = await repository.getActiveByEmail(
				"test@example.com" as NormalizedEmail,
			);

			expect(found).not.toBeNull();
			expect(found?.status).toBe("trialing");
		});

		it("returns null for canceled subscription", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });

			await repository.create({
				id: asMembershipSubscriptionId("sub-canceled-email"),
				userId: testUserId,
				stripeSubscriptionId: asStripeSubscriptionId("sub_canceled111"),
				stripeCustomerId: asStripeCustomerId("cus_canceled111"),
				status: "canceled",
				tierId: asMembershipTierId("standard"),
			});

			const found = await repository.getActiveByEmail(
				"test@example.com" as NormalizedEmail,
			);

			expect(found).toBeNull();
		});

		it("returns null for non-existent email", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });

			const found = await repository.getActiveByEmail(
				"nonexistent@example.com" as NormalizedEmail,
			);

			expect(found).toBeNull();
		});
	});

	describe("update", () => {
		it("updates subscription status", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });
			const subId = asMembershipSubscriptionId("sub-update-status");

			await repository.create({
				id: subId,
				userId: testUserId,
				stripeSubscriptionId: asStripeSubscriptionId("sub_update111"),
				stripeCustomerId: asStripeCustomerId("cus_update111"),
				status: "trialing",
				tierId: asMembershipTierId("standard"),
			});

			const updated = await repository.update(subId, {
				status: "active",
			});

			expect(updated).not.toBeNull();
			expect(updated?.status).toBe("active");
		});

		it("updates multiple fields", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });
			const subId = asMembershipSubscriptionId("sub-update-multi");
			const periodEnd = new Date("2024-12-31T23:59:59Z");

			await repository.create({
				id: subId,
				userId: testUserId,
				stripeSubscriptionId: asStripeSubscriptionId("sub_multi111"),
				stripeCustomerId: asStripeCustomerId("cus_multi111"),
				status: "active",
				tierId: asMembershipTierId("standard"),
			});

			const updated = await repository.update(subId, {
				status: "canceled",
				canceledAt: new Date("2024-06-15T10:00:00Z"),
				currentPeriodEnd: periodEnd,
			});

			expect(updated?.status).toBe("canceled");
			expect(updated?.canceledAt).toEqual(new Date("2024-06-15T10:00:00Z"));
			expect(updated?.currentPeriodEnd).toEqual(periodEnd);
		});

		it("updates invoice fields", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });
			const subId = asMembershipSubscriptionId("sub-update-invoice");

			await repository.create({
				id: subId,
				userId: testUserId,
				stripeSubscriptionId: asStripeSubscriptionId("sub_invoice111"),
				stripeCustomerId: asStripeCustomerId("cus_invoice111"),
				status: "active",
				tierId: asMembershipTierId("standard"),
			});

			const updated = await repository.update(subId, {
				stripeInvoiceId: "in_newInvoice",
				stripeInvoiceUrl: "https://stripe.com/invoice/new",
			});

			expect(updated?.stripeInvoiceId).toBe("in_newInvoice");
			expect(updated?.stripeInvoiceUrl).toBe("https://stripe.com/invoice/new");
		});

		it("updates trial and period start fields", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });
			const subId = asMembershipSubscriptionId("sub-update-trial");
			const periodStart = new Date("2026-01-15T00:00:00Z");
			const trialEnd = new Date("2026-01-22T00:00:00Z");

			await repository.create({
				id: subId,
				userId: testUserId,
				stripeSubscriptionId: asStripeSubscriptionId("sub_trial_update"),
				stripeCustomerId: asStripeCustomerId("cus_trial_update"),
				status: "trialing",
				tierId: asMembershipTierId("standard"),
			});

			const updated = await repository.update(subId, {
				currentPeriodStart: periodStart,
				trialEnd,
			});

			expect(updated?.currentPeriodStart).toEqual(periodStart);
			expect(updated?.trialEnd).toEqual(trialEnd);
		});

		it("returns null for non-existent subscription", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });

			const updated = await repository.update(
				asMembershipSubscriptionId("nonexistent"),
				{ status: "canceled" },
			);

			expect(updated).toBeNull();
		});
	});

	describe("list", () => {
		it("lists subscriptions with pagination", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });

			await repository.create({
				id: asMembershipSubscriptionId("sub-list-1"),
				userId: testUserId,
				stripeSubscriptionId: asStripeSubscriptionId("sub_list1"),
				stripeCustomerId: asStripeCustomerId("cus_list1"),
				status: "active",
				tierId: asMembershipTierId("standard"),
			});

			await repository.create({
				id: asMembershipSubscriptionId("sub-list-2"),
				userId: testUserId2,
				stripeSubscriptionId: asStripeSubscriptionId("sub_list2"),
				stripeCustomerId: asStripeCustomerId("cus_list2"),
				status: "active",
				tierId: asMembershipTierId("premium"),
			});

			const result = await repository.list({ limit: 10, offset: 0 });

			expect(result.subscriptions).toHaveLength(2);
			expect(result.total).toBe(2);
			expect(result.subscriptions[0].userEmail).toBeDefined();
			expect(result.subscriptions[0].userPhone).toBeDefined();
		});

		it("filters by status", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });

			await repository.create({
				id: asMembershipSubscriptionId("sub-active-filter"),
				userId: testUserId,
				stripeSubscriptionId: asStripeSubscriptionId("sub_active_f"),
				stripeCustomerId: asStripeCustomerId("cus_active_f"),
				status: "active",
				tierId: asMembershipTierId("standard"),
			});

			await repository.create({
				id: asMembershipSubscriptionId("sub-canceled-filter"),
				userId: testUserId2,
				stripeSubscriptionId: asStripeSubscriptionId("sub_canceled_f"),
				stripeCustomerId: asStripeCustomerId("cus_canceled_f"),
				status: "canceled",
				tierId: asMembershipTierId("standard"),
			});

			const result = await repository.list({
				filters: { status: "active" },
			});

			expect(result.subscriptions).toHaveLength(1);
			expect(result.subscriptions[0].status).toBe("active");
		});

		it("filters by tierId", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });

			await repository.create({
				id: asMembershipSubscriptionId("sub-standard-tier"),
				userId: testUserId,
				stripeSubscriptionId: asStripeSubscriptionId("sub_standard_t"),
				stripeCustomerId: asStripeCustomerId("cus_standard_t"),
				status: "active",
				tierId: asMembershipTierId("standard"),
			});

			await repository.create({
				id: asMembershipSubscriptionId("sub-premium-tier"),
				userId: testUserId2,
				stripeSubscriptionId: asStripeSubscriptionId("sub_premium_t"),
				stripeCustomerId: asStripeCustomerId("cus_premium_t"),
				status: "active",
				tierId: asMembershipTierId("premium"),
			});

			const result = await repository.list({
				filters: { tierId: asMembershipTierId("premium") },
			});

			expect(result.subscriptions).toHaveLength(1);
			expect(result.subscriptions[0].tierId).toBe("premium");
		});

		it("filters by email", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });

			await repository.create({
				id: asMembershipSubscriptionId("sub-email-filter"),
				userId: testUserId,
				stripeSubscriptionId: asStripeSubscriptionId("sub_email_f"),
				stripeCustomerId: asStripeCustomerId("cus_email_f"),
				status: "active",
				tierId: asMembershipTierId("standard"),
			});

			const result = await repository.list({
				filters: { email: "test@example" },
			});

			expect(result.subscriptions).toHaveLength(1);
			expect(result.subscriptions[0].userEmail).toBe("test@example.com");
		});

		it("filters by phone", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });

			await repository.create({
				id: asMembershipSubscriptionId("sub-phone-filter"),
				userId: testUserId,
				stripeSubscriptionId: asStripeSubscriptionId("sub_phone_f"),
				stripeCustomerId: asStripeCustomerId("cus_phone_f"),
				status: "active",
				tierId: asMembershipTierId("standard"),
			});

			const result = await repository.list({
				filters: { phone: "1234567" },
			});

			expect(result.subscriptions).toHaveLength(1);
			expect(result.subscriptions[0].userPhone).toBe("+15551234567");
		});

		it("filters by search across email and phone", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });

			await repository.create({
				id: asMembershipSubscriptionId("sub-search-filter"),
				userId: testUserId,
				stripeSubscriptionId: asStripeSubscriptionId("sub_search_f"),
				stripeCustomerId: asStripeCustomerId("cus_search_f"),
				status: "active",
				tierId: asMembershipTierId("standard"),
			});

			const result = await repository.list({
				filters: { search: "test@example" },
			});

			expect(result.subscriptions).toHaveLength(1);
		});

		it("returns empty result when no subscriptions", async () => {
			const repository = createSubscriptionRepository({ db: testDb.db });

			const result = await repository.list();

			expect(result.subscriptions).toHaveLength(0);
			expect(result.total).toBe(0);
		});
	});

	describe("error handling", () => {
		it("logs and throws DatabaseError when create fails", async () => {
			const logger = buildLogger();
			const repository = createSubscriptionRepository({
				db: testDb.db,
				logger,
			});

			await expect(
				repository.create({
					id: asMembershipSubscriptionId("sub-missing-row"),
					userId: asUserId("00000000-0000-0000-0000-000000000999"),
					stripeSubscriptionId: asStripeSubscriptionId("sub_missing_row"),
					stripeCustomerId: asStripeCustomerId("cus_missing_row"),
					status: "active",
					tierId: asMembershipTierId("standard"),
				}),
			).rejects.toMatchObject({
				name: "DatabaseError",
				code: "database.error",
			});
			expect(logger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "memberships.subscription_repository.create_failed",
				}),
			);
		});
	});
});
