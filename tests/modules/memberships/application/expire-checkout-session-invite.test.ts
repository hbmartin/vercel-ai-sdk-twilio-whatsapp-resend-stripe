import { describe, expect, it, vi } from "vitest";
import { asUserId } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import type { InviteRepository } from "@/modules/memberships/application/ports/invite-repository";
import type { MembershipTransactionRunner } from "@/modules/memberships/application/ports/membership-transaction-runner";
import { createExpireCheckoutSessionInvite } from "@/modules/memberships/application/use-cases/expire-checkout-session-invite";
import {
	asInviteId,
	asInviteToken,
	asStripeCheckoutSessionId,
} from "@/modules/memberships/domain";
import type { UserRepository } from "@/modules/users";

function buildLogger(): Logger {
	return {
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
		debug: vi.fn(),
	};
}

function buildInviteRepository(
	overrides: Partial<InviteRepository> = {},
): InviteRepository {
	const invite = {
		id: asInviteId("inv-1"),
		userId: asUserId("user-1"),
		token: asInviteToken(`token_${"a".repeat(32)}`),
		email: "member@example.com",
		name: "Member",
		phone: "+15555550123",
		status: "pre_payment" as const,
		stripeCustomerId: null,
		stripeCheckoutSessionId: asStripeCheckoutSessionId("cs_test_123"),
		trialDaysOverride: null,
		expiresAt: null,
		completedAt: null,
		revokedAt: null,
		createdAt: new Date("2026-01-01T00:00:00Z"),
		createdBy: null,
	};

	return {
		create: vi.fn(),
		getById: vi.fn().mockResolvedValue(invite),
		getByToken: vi.fn().mockResolvedValue(invite),
		getLatestByUserId: vi.fn().mockResolvedValue(invite),
		getByEmail: vi.fn(),
		list: vi.fn().mockResolvedValue({ invites: [invite], total: 1 }),
		revoke: vi.fn(),
		markCompleted: vi.fn(),
		updateStripeSession: vi.fn(),
		markExpired: vi.fn().mockResolvedValue(invite),
		...overrides,
	};
}

function buildUserRepository(
	overrides: Partial<UserRepository> = {},
): UserRepository {
	const user = {
		id: asUserId("user-1"),
		email: "member@example.com",
		name: "Member",
		phone: "+15555550123",
		kind: "external" as const,
		externalSource: "attio",
		externalRef: "rec-1",
		lastExternalVerificationAt: new Date("2026-01-01T00:00:00Z"),
		status: "pre_payment" as const,
	};

	return {
		getByEmail: vi.fn(),
		getByPhone: vi.fn(),
		getById: vi.fn().mockResolvedValue(user),
		getCredentialsByEmail: vi.fn(),
		create: vi.fn(),
		update: vi
			.fn()
			.mockResolvedValue({ outcome: "updated", previous: user, updated: user }),
		updateStatusIfCurrent: vi.fn().mockResolvedValue({ outcome: "updated" }),
		delete: vi.fn(),
		deleteByIdReturningUser: vi.fn(),
		countUsers: vi.fn(),
		listPaginated: vi.fn(),
		...overrides,
	};
}

function buildTransactionRunner(
	inviteRepository: InviteRepository,
	userRepository: UserRepository,
): MembershipTransactionRunner {
	return {
		run: vi.fn((fn) =>
			fn({
				inviteRepository,
				userRepository,
				subscriptionRepository: {
					create: vi.fn(),
					getById: vi.fn(),
					getByStripeSubscriptionId: vi.fn(),
					getByUserId: vi.fn(),
					getActiveByEmail: vi.fn(),
					update: vi.fn(),
					list: vi.fn(),
				},
			}),
		),
	};
}

describe("createExpireCheckoutSessionInvite", () => {
	it("expires invite and user for matching pending session", async () => {
		const inviteRepository = buildInviteRepository();
		const userRepository = buildUserRepository();
		const logger = buildLogger();
		const transactionRunner = buildTransactionRunner(
			inviteRepository,
			userRepository,
		);
		const expireCheckoutSessionInvite = createExpireCheckoutSessionInvite({
			inviteRepository,
			userRepository,
			transactionRunner,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			logger,
		});

		const result = await expireCheckoutSessionInvite({
			sessionId: asStripeCheckoutSessionId("cs_test_123"),
			inviteToken: asInviteToken(`token_${"a".repeat(32)}`),
		});

		expect(result).toEqual({
			outcome: "expired",
			inviteId: asInviteId("inv-1"),
			userId: asUserId("user-1"),
		});
		expect(inviteRepository.markExpired).toHaveBeenCalledWith(
			asInviteId("inv-1"),
		);
		expect(userRepository.update).toHaveBeenCalledWith({
			id: asUserId("user-1"),
			status: "expired",
		});
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.expire_checkout_session_invite.completed",
			}),
		);
	});

	it("skips when invite is not found", async () => {
		const inviteRepository = buildInviteRepository({
			getByToken: vi.fn().mockResolvedValue(null),
		});
		const userRepository = buildUserRepository();
		const expireCheckoutSessionInvite = createExpireCheckoutSessionInvite({
			inviteRepository,
			userRepository,
			transactionRunner: buildTransactionRunner(
				inviteRepository,
				userRepository,
			),
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			logger: buildLogger(),
		});

		const result = await expireCheckoutSessionInvite({
			sessionId: asStripeCheckoutSessionId("cs_test_123"),
			inviteToken: asInviteToken(`token_${"a".repeat(32)}`),
		});

		expect(result).toEqual({ outcome: "skipped", reason: "invite_not_found" });
	});

	it("skips when checkout session does not match invite", async () => {
		const inviteRepository = buildInviteRepository({
			getByToken: vi.fn().mockResolvedValue({
				id: asInviteId("inv-1"),
				userId: asUserId("user-1"),
				token: asInviteToken(`token_${"a".repeat(32)}`),
				email: "member@example.com",
				name: "Member",
				phone: "+15555550123",
				status: "pre_payment",
				stripeCustomerId: null,
				stripeCheckoutSessionId: asStripeCheckoutSessionId("cs_other"),
				trialDaysOverride: null,
				expiresAt: null,
				completedAt: null,
				revokedAt: null,
				createdAt: new Date("2026-01-01T00:00:00Z"),
				createdBy: null,
			}),
		});
		const userRepository = buildUserRepository();
		const expireCheckoutSessionInvite = createExpireCheckoutSessionInvite({
			inviteRepository,
			userRepository,
			transactionRunner: buildTransactionRunner(
				inviteRepository,
				userRepository,
			),
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			logger: buildLogger(),
		});

		const result = await expireCheckoutSessionInvite({
			sessionId: asStripeCheckoutSessionId("cs_test_123"),
			inviteToken: asInviteToken(`token_${"a".repeat(32)}`),
		});

		expect(result).toEqual({ outcome: "skipped", reason: "session_mismatch" });
		expect(inviteRepository.markExpired).not.toHaveBeenCalled();
	});

	it("skips when invite is not pending", async () => {
		const inviteRepository = buildInviteRepository({
			getByToken: vi.fn().mockResolvedValue({
				id: asInviteId("inv-1"),
				userId: asUserId("user-1"),
				token: asInviteToken(`token_${"a".repeat(32)}`),
				email: "member@example.com",
				name: "Member",
				phone: "+15555550123",
				status: "active",
				stripeCustomerId: null,
				stripeCheckoutSessionId: asStripeCheckoutSessionId("cs_test_123"),
				trialDaysOverride: null,
				expiresAt: null,
				completedAt: new Date("2026-01-01T00:00:00Z"),
				revokedAt: null,
				createdAt: new Date("2026-01-01T00:00:00Z"),
				createdBy: null,
			}),
		});
		const userRepository = buildUserRepository();
		const expireCheckoutSessionInvite = createExpireCheckoutSessionInvite({
			inviteRepository,
			userRepository,
			transactionRunner: buildTransactionRunner(
				inviteRepository,
				userRepository,
			),
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			logger: buildLogger(),
		});

		const result = await expireCheckoutSessionInvite({
			sessionId: asStripeCheckoutSessionId("cs_test_123"),
			inviteToken: asInviteToken(`token_${"a".repeat(32)}`),
		});

		expect(result).toEqual({
			outcome: "skipped",
			reason: "invite_not_pending",
		});
		expect(inviteRepository.markExpired).not.toHaveBeenCalled();
	});

	it("skips when invite cannot be marked expired", async () => {
		const inviteRepository = buildInviteRepository({
			markExpired: vi.fn().mockResolvedValue(null),
		});
		const userRepository = buildUserRepository();
		const expireCheckoutSessionInvite = createExpireCheckoutSessionInvite({
			inviteRepository,
			userRepository,
			transactionRunner: buildTransactionRunner(
				inviteRepository,
				userRepository,
			),
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			logger: buildLogger(),
		});

		const result = await expireCheckoutSessionInvite({
			sessionId: asStripeCheckoutSessionId("cs_test_123"),
			inviteToken: asInviteToken(`token_${"a".repeat(32)}`),
		});

		expect(result).toEqual({
			outcome: "skipped",
			reason: "invite_not_expirable",
		});
	});

	it("runs invite and user updates within a transaction", async () => {
		const inviteRepository = buildInviteRepository();
		const userRepository = buildUserRepository();
		const transactionRunner = buildTransactionRunner(
			inviteRepository,
			userRepository,
		);
		const expireCheckoutSessionInvite = createExpireCheckoutSessionInvite({
			inviteRepository,
			userRepository,
			transactionRunner,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			logger: buildLogger(),
		});

		await expireCheckoutSessionInvite({
			sessionId: asStripeCheckoutSessionId("cs_test_123"),
			inviteToken: asInviteToken(`token_${"a".repeat(32)}`),
		});

		expect(transactionRunner.run).toHaveBeenCalledOnce();
	});

	it("skips when user record is missing during status update", async () => {
		const inviteRepository = buildInviteRepository();
		const userRepository = buildUserRepository({
			update: vi.fn().mockResolvedValue({ outcome: "not_found" }),
		});
		const logger = buildLogger();
		const expireCheckoutSessionInvite = createExpireCheckoutSessionInvite({
			inviteRepository,
			userRepository,
			transactionRunner: buildTransactionRunner(
				inviteRepository,
				userRepository,
			),
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			logger,
		});

		const result = await expireCheckoutSessionInvite({
			sessionId: asStripeCheckoutSessionId("cs_test_123"),
			inviteToken: asInviteToken(`token_${"a".repeat(32)}`),
		});

		expect(result).toEqual({ outcome: "skipped", reason: "user_not_found" });
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.expire_checkout_session_invite.skipped",
			}),
		);
	});
});
