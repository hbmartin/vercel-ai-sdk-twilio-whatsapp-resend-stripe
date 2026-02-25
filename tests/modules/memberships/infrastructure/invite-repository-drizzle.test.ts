import { eq } from "drizzle-orm";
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
import type { UserId } from "@/modules/kernel/domain";
import { asUserId } from "@/modules/kernel/domain/ids";
import {
	membershipSubscription,
	user,
} from "@/modules/kernel/infrastructure/db/schema";
import type { Logger } from "@/modules/kernel/observability";
import {
	asInviteToken,
	asStripeCheckoutSessionId,
	asStripeCustomerId,
} from "@/modules/memberships/domain/ids";
import { createInviteRepository } from "@/modules/memberships/infrastructure/drizzle/invite-repository-drizzle";
import { asExternalRef } from "@/modules/users";
import type { PgliteTestDatabase } from "@/tests/support/pglite-test-db";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

const buildLogger = (): Logger => ({
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
	debug: vi.fn(),
});

describe("InviteRepositoryDrizzle", () => {
	let testDb: PgliteTestDatabase;

	beforeAll(async () => {
		testDb = await createPgliteTestDatabase();
	});

	afterAll(async () => {
		await testDb.close();
	});

	beforeEach(async () => {
		await testDb.reset();
	});

	const createExternalUser = async (params: {
		email: string;
		name: string;
		phone: string;
		status?:
			| "pre_payment"
			| "payment_link_sending"
			| "payment_link_sent"
			| "active"
			| "revoked"
			| "expired";
	}): Promise<UserId> => {
		const [created] = await testDb.db
			.insert(user)
			.values({
				email: params.email,
				name: params.name,
				phone: params.phone,
				kind: "external",
				status: params.status ?? "pre_payment",
				externalSource: "attio",
				externalRef: asExternalRef(`ref-${params.email}`),
				lastExternalVerificationAt: new Date("2024-01-01T00:00:00Z"),
			})
			.returning({ id: user.id });

		if (!created?.id) {
			throw new Error("Failed to create external user fixture");
		}
		return created?.id as UserId;
	};

	describe("create", () => {
		it("creates an invite with required fields", async () => {
			const repository = createInviteRepository({ db: testDb.db });
			const userId = await createExternalUser({
				email: "test@example.com",
				name: "Test User",
				phone: "+15551234567",
			});

			const invite = await repository.create({
				userId,
				expiresAt: new Date("2024-12-31T23:59:59Z"),
			});

			expect(invite.userId).toBe(userId);
			expect(invite.email).toBe("test@example.com");
			expect(invite.name).toBe("Test User");
			expect(invite.phone).toBe("+15551234567");
			expect(invite.status).toBe("pre_payment");
			expect(invite.token).toBeDefined();
			expect(invite.expiresAt).toEqual(new Date("2024-12-31T23:59:59Z"));
			expect(invite.trialDaysOverride).toBeNull();
		});

		it("persists and returns trialDaysOverride", async () => {
			const repository = createInviteRepository({ db: testDb.db });
			const userId = await createExternalUser({
				email: "trial-override@example.com",
				name: "Trial Override User",
				phone: "+15551234561",
			});

			const invite = await repository.create({
				userId,
				expiresAt: new Date("2024-12-31T23:59:59Z"),
				trialDaysOverride: 21,
			});

			expect(invite.trialDaysOverride).toBe(21);

			const fetched = await repository.getById(invite.id);
			expect(fetched?.trialDaysOverride).toBe(21);
		});
	});

	describe("lookup", () => {
		it("returns invite by id and token", async () => {
			const repository = createInviteRepository({ db: testDb.db });
			const userId = await createExternalUser({
				email: "lookup@example.com",
				name: "Lookup User",
				phone: "+15551234568",
			});
			const created = await repository.create({
				userId,
				expiresAt: new Date("2024-12-31T23:59:59Z"),
			});

			const foundById = await repository.getById(created.id);
			const foundByToken = await repository.getByToken(created.token);

			expect(foundById?.id).toBe(created.id);
			expect(foundByToken?.id).toBe(created.id);
			expect(foundByToken?.token).toBe(created.token);
		});

		it("returns latest invite by user id", async () => {
			const repository = createInviteRepository({ db: testDb.db });
			const userId = await createExternalUser({
				email: "latest@example.com",
				name: "Latest User",
				phone: "+15551234569",
			});

			await repository.create({
				userId,
				expiresAt: new Date("2024-12-31T23:59:59Z"),
			});
			const newest = await repository.create({
				userId,
				expiresAt: new Date("2025-12-31T23:59:59Z"),
			});

			const latest = await repository.getLatestByUserId(userId);

			expect(latest?.id).toBe(newest.id);
		});

		it("returns pending invite for email and excludes active users", async () => {
			const repository = createInviteRepository({ db: testDb.db });
			const userId = await createExternalUser({
				email: "email-lookup@example.com",
				name: "Email Lookup",
				phone: "+15550000001",
				status: "pre_payment",
			});
			await repository.create({
				userId,
				expiresAt: new Date("2024-12-31T23:59:59Z"),
			});

			const pending = await repository.getByEmail(
				"email-lookup@example.com" as NormalizedEmail,
			);
			expect(pending?.status).toBe("pre_payment");

			await testDb.db
				.update(user)
				.set({ status: "payment_link_sending" })
				.where(eq(user.id, userId));

			const sending = await repository.getByEmail(
				"email-lookup@example.com" as NormalizedEmail,
			);
			expect(sending?.status).toBe("payment_link_sending");

			await testDb.db
				.update(user)
				.set({ status: "active" })
				.where(eq(user.id, userId));

			const afterActive = await repository.getByEmail(
				"email-lookup@example.com" as NormalizedEmail,
			);
			expect(afterActive).toBeNull();
		});
	});

	describe("list", () => {
		it("lists invites and filters by status/email/phone/search", async () => {
			const repository = createInviteRepository({ db: testDb.db });
			const aliceId = await createExternalUser({
				email: "alice@example.com",
				name: "Alice Smith",
				phone: "+15550000002",
				status: "pre_payment",
			});
			const bobId = await createExternalUser({
				email: "bob@example.com",
				name: "Bob Jones",
				phone: "+15550000003",
				status: "active",
			});

			await repository.create({
				userId: aliceId,
				expiresAt: new Date("2024-12-31T23:59:59Z"),
			});
			await repository.create({
				userId: bobId,
				expiresAt: new Date("2024-12-31T23:59:59Z"),
			});

			const page = await repository.list({ limit: 1, offset: 0 });
			expect(page.invites).toHaveLength(1);
			expect(page.total).toBe(2);

			const byStatus = await repository.list({
				filters: { status: "pre_payment" },
			});
			expect(byStatus.invites).toHaveLength(1);
			expect(byStatus.invites[0]?.email).toBe("alice@example.com");

			const byEmail = await repository.list({ filters: { email: "bob" } });
			expect(byEmail.invites).toHaveLength(1);
			expect(byEmail.invites[0]?.email).toBe("bob@example.com");

			const byPhone = await repository.list({ filters: { phone: "000002" } });
			expect(byPhone.invites).toHaveLength(1);
			expect(byPhone.invites[0]?.phone).toBe("+15550000002");

			const bySearch = await repository.list({ filters: { search: "Smith" } });
			expect(bySearch.invites).toHaveLength(1);
			expect(bySearch.invites[0]?.name).toBe("Alice Smith");
		});

		it("returns hasCompletedOnboarding and latestSubscriptionStatus", async () => {
			const repository = createInviteRepository({ db: testDb.db });
			const userId = await createExternalUser({
				email: "enriched@example.com",
				name: "Enriched User",
				phone: "+15550000020",
				status: "active",
			});

			const invite = await repository.create({
				userId,
				expiresAt: new Date("2024-12-31T23:59:59Z"),
			});

			await testDb.db
				.update(user)
				.set({
					onboardingProfile: { completed: true },
					onboardingSummary: "User summary text",
				})
				.where(eq(user.id, userId));

			await testDb.db.insert(membershipSubscription).values({
				id: "sub_enriched_1",
				userId,
				inviteId: invite.id,
				stripeSubscriptionId: "stripe_sub_enriched",
				stripeCustomerId: "cus_enriched",
				status: "trialing",
				tierId: "tier_default",
			});

			const result = await repository.list();
			const listed = result.invites.find((i) => i.id === invite.id);

			expect(listed?.hasCompletedOnboarding).toBe(true);
			expect(listed?.latestSubscriptionStatus).toBe("trialing");
		});

		it("returns hasCompletedOnboarding false when onboarding is incomplete", async () => {
			const repository = createInviteRepository({ db: testDb.db });
			const userId = await createExternalUser({
				email: "no-onboarding@example.com",
				name: "No Onboarding",
				phone: "+15550000021",
				status: "active",
			});

			const invite = await repository.create({
				userId,
				expiresAt: new Date("2024-12-31T23:59:59Z"),
			});

			const result = await repository.list();
			const listed = result.invites.find((i) => i.id === invite.id);

			expect(listed?.hasCompletedOnboarding).toBe(false);
			expect(listed?.latestSubscriptionStatus).toBeNull();
		});

		it("falls back to userId when subscription has no inviteId", async () => {
			const repository = createInviteRepository({ db: testDb.db });
			const userId = await createExternalUser({
				email: "fallback@example.com",
				name: "Fallback User",
				phone: "+15550000022",
				status: "active",
			});

			const invite = await repository.create({
				userId,
				expiresAt: new Date("2024-12-31T23:59:59Z"),
			});

			await testDb.db.insert(membershipSubscription).values({
				id: "sub_fallback_1",
				userId,
				inviteId: null,
				stripeSubscriptionId: "stripe_sub_fallback",
				stripeCustomerId: "cus_fallback",
				status: "active",
				tierId: "tier_default",
			});

			const result = await repository.list();
			const listed = result.invites.find((i) => i.id === invite.id);

			expect(listed?.latestSubscriptionStatus).toBe("active");
		});

		it("prefers inviteId match over userId fallback", async () => {
			const repository = createInviteRepository({ db: testDb.db });
			const userId = await createExternalUser({
				email: "prefer-invite@example.com",
				name: "Prefer Invite",
				phone: "+15550000023",
				status: "active",
			});

			const invite = await repository.create({
				userId,
				expiresAt: new Date("2024-12-31T23:59:59Z"),
			});

			await testDb.db.insert(membershipSubscription).values({
				id: "sub_by_user",
				userId,
				inviteId: null,
				stripeSubscriptionId: "stripe_sub_by_user",
				stripeCustomerId: "cus_prefer",
				status: "canceled",
				tierId: "tier_default",
			});
			await testDb.db.insert(membershipSubscription).values({
				id: "sub_by_invite",
				userId,
				inviteId: invite.id,
				stripeSubscriptionId: "stripe_sub_by_invite",
				stripeCustomerId: "cus_prefer",
				status: "trialing",
				tierId: "tier_default",
			});

			const result = await repository.list();
			const listed = result.invites.find((i) => i.id === invite.id);

			expect(listed?.latestSubscriptionStatus).toBe("trialing");
		});
	});

	describe("mutations", () => {
		it("revokes invite once and returns null when already revoked", async () => {
			const repository = createInviteRepository({ db: testDb.db });
			const userId = await createExternalUser({
				email: "revoke@example.com",
				name: "Revoke User",
				phone: "+15550000004",
			});
			const created = await repository.create({
				userId,
				expiresAt: new Date("2024-12-31T23:59:59Z"),
			});
			const revokedAt = new Date("2024-06-15T10:00:00Z");

			const revoked = await repository.revoke(created.id, revokedAt);
			const second = await repository.revoke(created.id, new Date());

			expect(revoked?.revokedAt).toEqual(revokedAt);
			expect(second).toBeNull();
		});

		it("marks invite completed", async () => {
			const repository = createInviteRepository({ db: testDb.db });
			const userId = await createExternalUser({
				email: "complete@example.com",
				name: "Complete User",
				phone: "+15550000005",
			});
			const created = await repository.create({
				userId,
				expiresAt: new Date("2024-12-31T23:59:59Z"),
			});
			const completedAt = new Date("2024-06-15T10:00:00Z");

			const completed = await repository.markCompleted({
				inviteId: created.id,
				completedAt,
			});

			expect(completed?.completedAt).toEqual(completedAt);
		});

		it("updates Stripe session and blocks overwrite", async () => {
			const repository = createInviteRepository({ db: testDb.db });
			const userId = await createExternalUser({
				email: "stripe@example.com",
				name: "Stripe User",
				phone: "+15550000006",
			});
			const created = await repository.create({
				userId,
				expiresAt: new Date("2024-12-31T23:59:59Z"),
			});

			const first = await repository.updateStripeSession({
				inviteId: created.id,
				stripeCheckoutSessionId: asStripeCheckoutSessionId("cs_test123"),
				stripeCustomerId: asStripeCustomerId("cus_test123"),
			});
			const second = await repository.updateStripeSession({
				inviteId: created.id,
				stripeCheckoutSessionId: asStripeCheckoutSessionId("cs_new"),
			});

			expect(first).toEqual({
				outcome: "updated",
				stripeCustomerId: asStripeCustomerId("cus_test123"),
			});
			expect(second).toEqual({
				outcome: "not_updated",
				reason: "checkout_session_already_set",
				existingStripeCheckoutSessionId:
					asStripeCheckoutSessionId("cs_test123"),
			});
		});

		it("rotates Stripe session with expectedPreviousSessionId", async () => {
			const repository = createInviteRepository({ db: testDb.db });
			const userId = await createExternalUser({
				email: "stripe-rotate@example.com",
				name: "Stripe Rotate User",
				phone: "+15550000016",
			});
			const created = await repository.create({
				userId,
				expiresAt: new Date("2024-12-31T23:59:59Z"),
			});

			const first = await repository.updateStripeSession({
				inviteId: created.id,
				stripeCheckoutSessionId: asStripeCheckoutSessionId("cs_old"),
				stripeCustomerId: asStripeCustomerId("cus_old"),
			});
			expect(first).toEqual({
				outcome: "updated",
				stripeCustomerId: asStripeCustomerId("cus_old"),
			});

			const wrongPrevious = await repository.updateStripeSession({
				inviteId: created.id,
				stripeCheckoutSessionId: asStripeCheckoutSessionId("cs_new"),
				expectedPreviousSessionId: asStripeCheckoutSessionId("cs_wrong"),
			});
			expect(wrongPrevious).toEqual({
				outcome: "not_updated",
				reason: "expected_previous_session_mismatch",
				existingStripeCheckoutSessionId: asStripeCheckoutSessionId("cs_old"),
			});

			const rotated = await repository.updateStripeSession({
				inviteId: created.id,
				stripeCheckoutSessionId: asStripeCheckoutSessionId("cs_new"),
				stripeCustomerId: asStripeCustomerId("cus_new"),
				expectedPreviousSessionId: asStripeCheckoutSessionId("cs_old"),
			});
			expect(rotated).toEqual({
				outcome: "updated",
				stripeCustomerId: asStripeCustomerId("cus_new"),
			});
		});

		it("marks pending invite expired and skips revoked invites", async () => {
			const repository = createInviteRepository({ db: testDb.db });
			const pendingUserId = await createExternalUser({
				email: "pending@example.com",
				name: "Pending",
				phone: "+15550000007",
			});
			const revokedUserId = await createExternalUser({
				email: "revoked@example.com",
				name: "Revoked",
				phone: "+15550000008",
			});
			const pending = await repository.create({
				userId: pendingUserId,
				expiresAt: new Date("2026-12-31T23:59:59Z"),
			});
			const revoked = await repository.create({
				userId: revokedUserId,
				expiresAt: new Date("2026-12-31T23:59:59Z"),
			});
			await repository.revoke(revoked.id, new Date("2026-01-01T00:00:00Z"));

			const expired = await repository.markExpired(pending.id);
			const revokedResult = await repository.markExpired(revoked.id);

			expect(expired).not.toBeNull();
			expect(expired?.expiresAt).not.toBeNull();
			expect(revokedResult).toBeNull();
		});
	});

	describe("error handling", () => {
		it("logs and throws DatabaseError when create fails", async () => {
			const logger = buildLogger();
			const repository = createInviteRepository({
				db: testDb.db,
				logger,
			});

			await expect(
				repository.create({
					userId: asUserId("00000000-0000-0000-0000-000000000999"),
					expiresAt: new Date("2026-12-31T23:59:59Z"),
				}),
			).rejects.toMatchObject({
				name: "DatabaseError",
				code: "database.error",
			});
			expect(logger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "memberships.invite_repository.create_failed",
				}),
			);
		});

		it("returns null for unknown token", async () => {
			const repository = createInviteRepository({ db: testDb.db });
			const found = await repository.getByToken(asInviteToken("x".repeat(48)));
			expect(found).toBeNull();
		});
	});
});
