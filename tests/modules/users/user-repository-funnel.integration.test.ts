import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { NormalizedEmail } from "@/modules/kernel";
import { toE164PhoneNumber } from "@/modules/kernel/domain";
import {
	chat as chatTable,
	message as messageTable,
	membershipSubscription as subscriptionTable,
	user as userTable,
} from "@/modules/kernel/infrastructure/db/schema";
import { createUserRepository } from "@/modules/users/infrastructure/drizzle/user-repository-drizzle";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

function randomPhone() {
	return toE164PhoneNumber(
		`+1${Math.floor(Math.random() * 9_000_000_000 + 1_000_000_000)}`,
	);
}

function randomEmail(): NormalizedEmail {
	return `user-${crypto.randomUUID()}@example.com`.toLowerCase() as NormalizedEmail;
}

describe("listExternalUsersForFunnel (integration)", () => {
	const testDb = createPgliteTestDatabase();
	let db: Awaited<typeof testDb>;

	beforeAll(async () => {
		db = await testDb;
	});

	beforeEach(async () => {
		await db.truncate();
	});

	afterAll(async () => {
		await db.close();
	});

	it("returns only external users", async () => {
		await db.db.insert(userTable).values({
			name: "Internal User",
			email: randomEmail(),
			phone: randomPhone(),
			kind: "internal",
			status: "active",
			password: "hashed",
		});

		await db.db.insert(userTable).values({
			name: "External User",
			email: randomEmail(),
			phone: randomPhone(),
			kind: "external",
			status: "pre_payment",
			externalSource: "attio",
			externalRef: "ext-1",
			lastExternalVerificationAt: new Date("2026-01-01T00:00:00Z"),
		});

		const repo = createUserRepository({ db: db.db });
		const rows = await repo.listExternalUsersForFunnel();

		expect(rows).toHaveLength(1);
		expect(rows[0].name).toBe("External User");
		expect(rows[0].status).toBe("pre_payment");
	});

	it("returns null lastMessageAt when no messages exist", async () => {
		const [user] = await db.db
			.insert(userTable)
			.values({
				name: "No Messages",
				email: randomEmail(),
				phone: randomPhone(),
				kind: "external",
				status: "pre_payment",
				externalSource: "attio",
				externalRef: "ext-2",
				lastExternalVerificationAt: new Date("2026-01-01T00:00:00Z"),
			})
			.returning();

		const repo = createUserRepository({ db: db.db });
		const rows = await repo.listExternalUsersForFunnel();

		expect(rows).toHaveLength(1);
		expect(rows[0].lastMessageAt).toBeNull();
		expect(rows[0].id).toBe(user.id);
	});

	it("returns lastMessageAt when user has inbound messages", async () => {
		const [user] = await db.db
			.insert(userTable)
			.values({
				name: "With Messages",
				email: randomEmail(),
				phone: randomPhone(),
				kind: "external",
				status: "pre_payment",
				externalSource: "attio",
				externalRef: "ext-3",
				lastExternalVerificationAt: new Date("2026-01-01T00:00:00Z"),
			})
			.returning();

		const messageDate = new Date("2026-02-01T10:00:00Z");
		const [chat] = await db.db
			.insert(chatTable)
			.values({
				userId: user.id,
				title: "Test Chat",
				createdAt: new Date("2026-01-15T00:00:00Z"),
			})
			.returning();

		await db.db.insert(messageTable).values({
			chatId: chat.id,
			role: "user",
			parts: [],
			attachments: [],
			createdAt: messageDate,
			source: 1,
		});

		const repo = createUserRepository({ db: db.db });
		const rows = await repo.listExternalUsersForFunnel();

		expect(rows).toHaveLength(1);
		expect(rows[0].lastMessageAt).toEqual(messageDate);
	});

	it("returns latest subscription status", async () => {
		const [user] = await db.db
			.insert(userTable)
			.values({
				name: "With Sub",
				email: randomEmail(),
				phone: randomPhone(),
				kind: "external",
				status: "active",
				externalSource: "attio",
				externalRef: "ext-4",
				lastExternalVerificationAt: new Date("2026-01-01T00:00:00Z"),
			})
			.returning();

		await db.db.insert(subscriptionTable).values({
			id: `sub-old-${crypto.randomUUID().slice(0, 8)}`,
			userId: user.id,
			stripeSubscriptionId: `sub_old_${crypto.randomUUID().slice(0, 8)}`,
			stripeCustomerId: `cus_${crypto.randomUUID().slice(0, 8)}`,
			status: "trialing",
			tierId: "standard",
			createdAt: new Date("2026-01-01T00:00:00Z"),
		});

		await db.db.insert(subscriptionTable).values({
			id: `sub-new-${crypto.randomUUID().slice(0, 8)}`,
			userId: user.id,
			stripeSubscriptionId: `sub_new_${crypto.randomUUID().slice(0, 8)}`,
			stripeCustomerId: `cus_${crypto.randomUUID().slice(0, 8)}`,
			status: "active",
			tierId: "standard",
			createdAt: new Date("2026-02-01T00:00:00Z"),
		});

		const repo = createUserRepository({ db: db.db });
		const rows = await repo.listExternalUsersForFunnel();

		expect(rows).toHaveLength(1);
		expect(rows[0].subscriptionStatus).toBe("active");
	});

	it("returns a single row when subscriptions share the same createdAt", async () => {
		const [user] = await db.db
			.insert(userTable)
			.values({
				name: "Same Timestamp Subscriptions",
				email: randomEmail(),
				phone: randomPhone(),
				kind: "external",
				status: "active",
				externalSource: "attio",
				externalRef: "ext-duplicate-sub",
				lastExternalVerificationAt: new Date("2026-01-01T00:00:00Z"),
			})
			.returning();

		const sharedCreatedAt = new Date("2026-02-01T00:00:00Z");

		await db.db.insert(subscriptionTable).values({
			id: `sub-a-${crypto.randomUUID().slice(0, 8)}`,
			userId: user.id,
			stripeSubscriptionId: `sub_a_${crypto.randomUUID().slice(0, 8)}`,
			stripeCustomerId: `cus_${crypto.randomUUID().slice(0, 8)}`,
			status: "trialing",
			tierId: "standard",
			createdAt: sharedCreatedAt,
		});

		await db.db.insert(subscriptionTable).values({
			id: `sub-z-${crypto.randomUUID().slice(0, 8)}`,
			userId: user.id,
			stripeSubscriptionId: `sub_z_${crypto.randomUUID().slice(0, 8)}`,
			stripeCustomerId: `cus_${crypto.randomUUID().slice(0, 8)}`,
			status: "active",
			tierId: "standard",
			createdAt: sharedCreatedAt,
		});

		const repo = createUserRepository({ db: db.db });
		const rows = await repo.listExternalUsersForFunnel();

		expect(rows).toHaveLength(1);
		expect(rows[0].subscriptionStatus).toBe("active");
	});

	it("returns null subscriptionStatus when no subscriptions exist", async () => {
		await db.db.insert(userTable).values({
			name: "No Sub",
			email: randomEmail(),
			phone: randomPhone(),
			kind: "external",
			status: "pre_payment",
			externalSource: "attio",
			externalRef: "ext-5",
			lastExternalVerificationAt: new Date("2026-01-01T00:00:00Z"),
		});

		const repo = createUserRepository({ db: db.db });
		const rows = await repo.listExternalUsersForFunnel();

		expect(rows).toHaveLength(1);
		expect(rows[0].subscriptionStatus).toBeNull();
	});

	it("returns onboardingProfile when set", async () => {
		const profile = {
			profile: { industryExpertise: ["fintech"] },
			metadata: { completedAt: "2025-06-01T12:00:00.000Z", version: 1 },
		};

		await db.db.insert(userTable).values({
			name: "Onboarded",
			email: randomEmail(),
			phone: randomPhone(),
			kind: "external",
			status: "pre_payment",
			externalSource: "attio",
			externalRef: "ext-6",
			lastExternalVerificationAt: new Date("2026-01-01T00:00:00Z"),
			onboardingProfile: profile,
		});

		const repo = createUserRepository({ db: db.db });
		const rows = await repo.listExternalUsersForFunnel();

		expect(rows).toHaveLength(1);
		expect(rows[0].onboardingProfile).not.toBeNull();
		expect(rows[0].onboardingProfile?.profile.industryExpertise).toEqual([
			"fintech",
		]);
	});

	it("orders results by email", async () => {
		await db.db.insert(userTable).values([
			{
				name: "User B",
				email: "b@example.com",
				phone: randomPhone(),
				kind: "external",
				status: "pre_payment",
				externalSource: "attio",
				externalRef: "ext-b",
				lastExternalVerificationAt: new Date("2026-01-01T00:00:00Z"),
			},
			{
				name: "User A",
				email: "a@example.com",
				phone: randomPhone(),
				kind: "external",
				status: "pre_payment",
				externalSource: "attio",
				externalRef: "ext-a",
				lastExternalVerificationAt: new Date("2026-01-01T00:00:00Z"),
			},
		]);

		const repo = createUserRepository({ db: db.db });
		const rows = await repo.listExternalUsersForFunnel();

		expect(rows).toHaveLength(2);
		expect(rows[0].email).toBe("a@example.com");
		expect(rows[1].email).toBe("b@example.com");
	});
});
