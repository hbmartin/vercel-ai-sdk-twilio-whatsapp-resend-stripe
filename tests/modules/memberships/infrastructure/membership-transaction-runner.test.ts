import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { MembershipTransactionRunner } from "@/modules/memberships/application/ports/membership-transaction-runner";
import type { InviteToken } from "@/modules/memberships/domain/ids";
import { createInviteRepository } from "@/modules/memberships/infrastructure/drizzle/invite-repository-drizzle";
import { createSubscriptionRepository } from "@/modules/memberships/infrastructure/drizzle/subscription-repository-drizzle";
import { createMembershipTransactionRunner } from "@/modules/memberships/infrastructure/transaction/membership-transaction-runner";
import { createUserRepository } from "@/modules/users/infrastructure/drizzle/user-repository-drizzle";
import type { PgliteTestDatabase } from "@/tests/support/pglite-test-db";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

describe("MembershipTransactionRunner", () => {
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

	const buildRunner = (): MembershipTransactionRunner =>
		createMembershipTransactionRunner({
			db: testDb.db,
			createInviteRepository: (params) => createInviteRepository(params),
			createSubscriptionRepository: (params) =>
				createSubscriptionRepository(params),
			createUserRepository: (params) => createUserRepository(params),
		});

	it("provides invite and subscription repositories in transaction context", async () => {
		const runner = buildRunner();

		const result = await runner.run(async (context) => {
			expect(context.inviteRepository).toBeDefined();
			expect(context.subscriptionRepository).toBeDefined();
			expect(typeof context.inviteRepository.create).toBe("function");
			expect(typeof context.subscriptionRepository.create).toBe("function");
			return "success";
		});

		expect(result).toBe("success");
	});

	it("creates invite within transaction", async () => {
		const runner = buildRunner();

		const invite = await runner.run(async (context) => {
			const createdUser = await context.userRepository.create({
				kind: "external",
				email: "tx-test@example.com",
				name: "Transaction Test User",
				phone: "+15551234567",
				externalSource: "attio",
				externalRef: "tx-test-1",
				lastExternalVerificationAt: new Date("2024-01-01T00:00:00Z"),
				status: "pre_payment",
			});

			return context.inviteRepository.create({
				userId: createdUser.id,
				expiresAt: new Date("2024-12-31T23:59:59Z"),
			});
		});

		expect(invite.email).toBe("tx-test@example.com");
		expect(invite.status).toBe("pre_payment");
	});

	it("rolls back on error", async () => {
		const runner = buildRunner();

		let createdInviteToken: InviteToken | null = null;

		try {
			await runner.run(async (context) => {
				const createdUser = await context.userRepository.create({
					kind: "external",
					email: "rollback-test@example.com",
					name: "Rollback Test User",
					phone: "+15551234567",
					externalSource: "attio",
					externalRef: "rollback-test-1",
					lastExternalVerificationAt: new Date("2024-01-01T00:00:00Z"),
					status: "pre_payment",
				});

				const invite = await context.inviteRepository.create({
					userId: createdUser.id,
					expiresAt: new Date("2024-12-31T23:59:59Z"),
				});
				createdInviteToken = invite.token;

				throw new Error("Intentional error to trigger rollback");
			});
		} catch {
			// Expected error
		}

		const freshRunner = buildRunner();
		const verifyInvite = await freshRunner.run(async (context) => {
			if (!createdInviteToken) {
				return null;
			}
			return context.inviteRepository.getByToken(createdInviteToken);
		});

		expect(verifyInvite).toBeNull();
	});
});
