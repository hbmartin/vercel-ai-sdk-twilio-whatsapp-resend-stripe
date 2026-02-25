import { describe, expect, it, vi } from "vitest";
import { asUserId } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import type { InviteRepository } from "@/modules/memberships/application/ports/invite-repository";
import type { StripeGateway } from "@/modules/memberships/application/ports/stripe-gateway";
import { createGetPaymentLink } from "@/modules/memberships/application/use-cases/get-payment-link";
import {
	asInviteId,
	asInviteToken,
	asStripeCheckoutSessionId,
} from "@/modules/memberships/domain";
import type { UserRepository } from "@/modules/users";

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
		stripeCheckoutSessionId: null,
		trialDaysOverride: null,
		expiresAt: new Date("2026-03-01T00:00:00Z"),
		completedAt: null,
		revokedAt: null,
		createdAt: new Date("2026-01-01T00:00:00Z"),
		createdBy: null,
	};

	return {
		create: vi.fn(),
		getById: vi.fn(),
		getByToken: vi.fn(),
		getLatestByUserId: vi.fn().mockResolvedValue(invite),
		getByEmail: vi.fn(),
		list: vi.fn().mockResolvedValue({ invites: [invite], total: 1 }),
		revoke: vi.fn(),
		markCompleted: vi.fn(),
		updateStripeSession: vi.fn(),
		markExpired: vi.fn(),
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

function buildLogger(): Logger {
	return {
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
		debug: vi.fn(),
	};
}

function buildStripeGateway(
	overrides: Partial<StripeGateway> = {},
): StripeGateway {
	return {
		createCheckoutSession: vi.fn(),
		getCheckoutSession: vi.fn().mockResolvedValue(null),
		expireCheckoutSession: vi.fn(),
		getSubscription: vi.fn(),
		getInvoice: vi.fn(),
		verifyWebhookSignature: vi.fn(),
		...overrides,
	};
}

const TEST_SESSION_ID = asStripeCheckoutSessionId("cs_test_session_123");

function buildInviteWithSession() {
	return {
		id: asInviteId("inv-1"),
		userId: asUserId("user-1"),
		token: asInviteToken(`token_${"a".repeat(32)}`),
		email: "member@example.com",
		name: "Member",
		phone: "+15555550123",
		status: "pre_payment" as const,
		stripeCustomerId: null,
		stripeCheckoutSessionId: TEST_SESSION_ID,
		trialDaysOverride: null,
		expiresAt: new Date("2026-03-01T00:00:00Z"),
		completedAt: null,
		revokedAt: null,
		createdAt: new Date("2026-01-01T00:00:00Z"),
		createdBy: null,
	};
}

describe("createGetPaymentLink", () => {
	it("returns link and marks user payment_link_sent", async () => {
		const userRepository = buildUserRepository();
		const logger = buildLogger();
		const getPaymentLink = createGetPaymentLink({
			inviteRepository: buildInviteRepository(),
			userRepository,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await getPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({
			status: "success",
			url: "https://example.com/invite/token_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/checkout",
		});
		expect(userRepository.updateStatusIfCurrent).toHaveBeenCalledWith({
			id: asUserId("user-1"),
			newStatus: "payment_link_sending",
			expectedCurrentStatuses: [
				"pre_payment",
				"payment_link_sent",
				"payment_link_sending",
			],
		});
		expect(userRepository.update).toHaveBeenCalledWith({
			id: asUserId("user-1"),
			status: "payment_link_sent",
		});
		expect(logger.info).toHaveBeenCalledWith({
			event: "memberships.get_payment_link.started",
			details: {
				userId: asUserId("user-1"),
			},
		});
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.get_payment_link.completed",
				details: expect.objectContaining({
					userId: asUserId("user-1"),
					inviteId: asInviteId("inv-1"),
					outcome: "success",
					durationMs: expect.any(Number),
				}),
			}),
		);
		expect(logger.info).toHaveBeenCalledWith({
			event: "memberships.get_payment_link.fallback_checkout_url_generated",
			details: {
				inviteId: asInviteId("inv-1"),
				reason: "stripe_gateway_unavailable",
				fallbackCheckoutUrl:
					"https://example.com/invite/token_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/checkout",
			},
		});
		expect(logger.info).toHaveBeenCalledWith({
			event: "memberships.get_payment_link.url_ready_to_send",
			details: {
				userId: asUserId("user-1"),
				inviteId: asInviteId("inv-1"),
				paymentLinkUrl:
					"https://example.com/invite/token_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/checkout",
			},
		});
	});

	it("returns failure for active users", async () => {
		const userRepository = buildUserRepository({
			getById: vi.fn().mockResolvedValue({
				id: asUserId("user-1"),
				email: "member@example.com",
				name: "Member",
				phone: "+15555550123",
				kind: "external",
				externalSource: "attio",
				externalRef: "rec-1",
				lastExternalVerificationAt: new Date("2026-01-01T00:00:00Z"),
				status: "active",
			}),
		});
		const logger = buildLogger();
		const getPaymentLink = createGetPaymentLink({
			inviteRepository: buildInviteRepository(),
			userRepository,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await getPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({ status: "failure", error: "user_blocked" });
		expect(logger.warn).toHaveBeenCalledWith({
			event: "memberships.get_payment_link.user_blocked",
			details: {
				userId: asUserId("user-1"),
				status: "active",
			},
		});
	});

	it("returns failure when no invite is found", async () => {
		const inviteRepository = buildInviteRepository({
			getLatestByUserId: vi.fn().mockResolvedValue(null),
		});
		const logger = buildLogger();
		const getPaymentLink = createGetPaymentLink({
			inviteRepository,
			userRepository: buildUserRepository(),
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await getPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({ status: "failure", error: "invite_not_found" });
		expect(logger.warn).toHaveBeenCalledWith({
			event: "memberships.get_payment_link.invite_not_found",
			details: {
				userId: asUserId("user-1"),
			},
		});
	});

	it("returns failure when user is not found", async () => {
		const userRepository = buildUserRepository({
			getById: vi.fn().mockResolvedValue(null),
		});
		const logger = buildLogger();
		const getPaymentLink = createGetPaymentLink({
			inviteRepository: buildInviteRepository(),
			userRepository,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await getPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({ status: "failure", error: "user_not_found" });
		expect(logger.warn).toHaveBeenCalledWith({
			event: "memberships.get_payment_link.user_not_found",
			details: { userId: asUserId("user-1") },
		});
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.get_payment_link.completed",
				details: expect.objectContaining({
					outcome: "failure",
					reason: "user_not_found",
				}),
			}),
		);
	});

	it("returns failure when status transition is contested", async () => {
		const userRepository = buildUserRepository({
			updateStatusIfCurrent: vi
				.fn()
				.mockResolvedValue({ outcome: "not_updated" }),
		});
		const logger = buildLogger();
		const getPaymentLink = createGetPaymentLink({
			inviteRepository: buildInviteRepository(),
			userRepository,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await getPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({
			status: "failure",
			error: "status_transition_contested",
		});
		expect(logger.warn).toHaveBeenCalledWith({
			event: "memberships.get_payment_link.status_transition_contested",
			details: {
				userId: asUserId("user-1"),
				inviteId: asInviteId("inv-1"),
			},
		});
	});

	it("returns success when post-send status update fails", async () => {
		const userRepository = buildUserRepository({
			update: vi
				.fn()
				.mockRejectedValue(new Error("Transient DB write failure")),
		});
		const logger = buildLogger();
		const getPaymentLink = createGetPaymentLink({
			inviteRepository: buildInviteRepository(),
			userRepository,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await getPaymentLink({ userId: asUserId("user-1") });

		expect(result).toMatchObject({
			status: "success",
			url: expect.stringContaining("/invite/"),
		});
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.get_payment_link.post_send_status_update_failed",
				details: expect.objectContaining({
					userId: asUserId("user-1"),
					error: "Transient DB write failure",
				}),
			}),
		);
	});

	it("returns failure when userRepository.getById throws", async () => {
		const userRepository = buildUserRepository({
			getById: vi.fn().mockRejectedValue(new Error("DB connection lost")),
		});
		const logger = buildLogger();
		const getPaymentLink = createGetPaymentLink({
			inviteRepository: buildInviteRepository(),
			userRepository,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await getPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({
			status: "failure",
			error: "DB connection lost",
		});
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.get_payment_link.unexpected_infrastructure_error",
				details: expect.objectContaining({
					userId: asUserId("user-1"),
					error: "DB connection lost",
				}),
			}),
		);
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.get_payment_link.completed",
				details: expect.objectContaining({
					outcome: "failure",
					reason: "infrastructure_error",
				}),
			}),
		);
	});

	it("marks user expired when invite has expired", async () => {
		const inviteRepository = buildInviteRepository({
			getLatestByUserId: vi.fn().mockResolvedValue({
				id: asInviteId("inv-1"),
				userId: asUserId("user-1"),
				token: asInviteToken(`token_${"a".repeat(32)}`),
				email: "member@example.com",
				name: "Member",
				phone: "+15555550123",
				status: "pre_payment",
				stripeCustomerId: null,
				stripeCheckoutSessionId: null,
				trialDaysOverride: null,
				expiresAt: new Date("2026-01-01T00:00:00Z"),
				completedAt: null,
				revokedAt: null,
				createdAt: new Date("2025-12-01T00:00:00Z"),
				createdBy: null,
			}),
		});
		const userRepository = buildUserRepository();
		const getPaymentLink = createGetPaymentLink({
			inviteRepository,
			userRepository,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
		});

		const result = await getPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({ status: "failure", error: "invite_expired" });
		expect(userRepository.update).toHaveBeenCalledWith({
			id: asUserId("user-1"),
			status: "expired",
		});
	});

	it("marks user revoked when invite has been revoked", async () => {
		const inviteRepository = buildInviteRepository({
			getLatestByUserId: vi.fn().mockResolvedValue({
				id: asInviteId("inv-1"),
				userId: asUserId("user-1"),
				token: asInviteToken(`token_${"a".repeat(32)}`),
				email: "member@example.com",
				name: "Member",
				phone: "+15555550123",
				status: "pre_payment",
				stripeCustomerId: null,
				stripeCheckoutSessionId: null,
				trialDaysOverride: null,
				expiresAt: new Date("2026-03-01T00:00:00Z"),
				completedAt: null,
				revokedAt: new Date("2026-01-15T00:00:00Z"),
				createdAt: new Date("2026-01-01T00:00:00Z"),
				createdBy: null,
			}),
		});
		const userRepository = buildUserRepository();
		const logger = buildLogger();
		const getPaymentLink = createGetPaymentLink({
			inviteRepository,
			userRepository,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await getPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({ status: "failure", error: "invite_revoked" });
		expect(userRepository.update).toHaveBeenCalledWith({
			id: asUserId("user-1"),
			status: "revoked",
		});
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.get_payment_link.invite_revoked",
			}),
		);
	});

	it("marks user active when invite is already completed", async () => {
		const inviteRepository = buildInviteRepository({
			getLatestByUserId: vi.fn().mockResolvedValue({
				id: asInviteId("inv-1"),
				userId: asUserId("user-1"),
				token: asInviteToken(`token_${"a".repeat(32)}`),
				email: "member@example.com",
				name: "Member",
				phone: "+15555550123",
				status: "pre_payment",
				stripeCustomerId: null,
				stripeCheckoutSessionId: null,
				trialDaysOverride: null,
				expiresAt: new Date("2026-03-01T00:00:00Z"),
				completedAt: new Date("2026-01-20T00:00:00Z"),
				revokedAt: null,
				createdAt: new Date("2026-01-01T00:00:00Z"),
				createdBy: null,
			}),
		});
		const userRepository = buildUserRepository();
		const logger = buildLogger();
		const getPaymentLink = createGetPaymentLink({
			inviteRepository,
			userRepository,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await getPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({
			status: "failure",
			error: "invite_already_completed",
		});
		expect(userRepository.update).toHaveBeenCalledWith({
			id: asUserId("user-1"),
			status: "active",
		});
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.get_payment_link.invite_completed",
			}),
		);
	});

	it("reuses existing open Stripe session URL when available", async () => {
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue({
				id: TEST_SESSION_ID,
				url: "https://checkout.stripe.com/existing-session",
				status: "open",
				customerId: null,
				customerEmail: null,
				customerPhone: null,
				subscriptionId: null,
				metadata: {},
			}),
		});
		const inviteRepository = buildInviteRepository({
			getLatestByUserId: vi.fn().mockResolvedValue(buildInviteWithSession()),
		});
		const logger = buildLogger();
		const getPaymentLink = createGetPaymentLink({
			inviteRepository,
			userRepository: buildUserRepository(),
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			stripeGateway,
			logger,
		});

		const result = await getPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({
			status: "success",
			url: "https://checkout.stripe.com/existing-session",
		});
		expect(stripeGateway.getCheckoutSession).toHaveBeenCalledWith(
			TEST_SESSION_ID,
		);
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.get_payment_link.existing_session_reused",
				details: expect.objectContaining({
					inviteId: asInviteId("inv-1"),
					sessionId: TEST_SESSION_ID,
				}),
			}),
		);
	});

	it("falls back to generic URL when existing session is expired", async () => {
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue({
				id: TEST_SESSION_ID,
				url: null,
				status: "expired",
				customerId: null,
				customerEmail: null,
				customerPhone: null,
				subscriptionId: null,
				metadata: {},
			}),
		});
		const inviteRepository = buildInviteRepository({
			getLatestByUserId: vi.fn().mockResolvedValue(buildInviteWithSession()),
		});
		const logger = buildLogger();
		const getPaymentLink = createGetPaymentLink({
			inviteRepository,
			userRepository: buildUserRepository(),
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			stripeGateway,
			logger,
		});

		const result = await getPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({
			status: "success",
			url: "https://example.com/invite/token_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/checkout",
		});
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.get_payment_link.existing_session_unusable",
				details: expect.objectContaining({
					fallbackCheckoutUrl:
						"https://example.com/invite/token_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/checkout",
				}),
			}),
		);
	});

	it("falls back to generic URL when existing session has no URL", async () => {
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue({
				id: TEST_SESSION_ID,
				url: null,
				status: "open",
				customerId: null,
				customerEmail: null,
				customerPhone: null,
				subscriptionId: null,
				metadata: {},
			}),
		});
		const inviteRepository = buildInviteRepository({
			getLatestByUserId: vi.fn().mockResolvedValue(buildInviteWithSession()),
		});
		const getPaymentLink = createGetPaymentLink({
			inviteRepository,
			userRepository: buildUserRepository(),
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			stripeGateway,
			logger: buildLogger(),
		});

		const result = await getPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({
			status: "success",
			url: "https://example.com/invite/token_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/checkout",
		});
		expect(stripeGateway.getCheckoutSession).toHaveBeenCalledWith(
			TEST_SESSION_ID,
		);
	});

	it("falls back to generic URL when getCheckoutSession returns null", async () => {
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(null),
		});
		const inviteRepository = buildInviteRepository({
			getLatestByUserId: vi.fn().mockResolvedValue(buildInviteWithSession()),
		});
		const logger = buildLogger();
		const getPaymentLink = createGetPaymentLink({
			inviteRepository,
			userRepository: buildUserRepository(),
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			stripeGateway,
			logger,
		});

		const result = await getPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({
			status: "success",
			url: "https://example.com/invite/token_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/checkout",
		});
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.get_payment_link.existing_session_unusable",
				details: expect.objectContaining({
					fallbackCheckoutUrl:
						"https://example.com/invite/token_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/checkout",
				}),
			}),
		);
	});

	it("falls back to generic URL when getCheckoutSession throws", async () => {
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi
				.fn()
				.mockRejectedValue(new Error("Stripe API unavailable")),
		});
		const inviteRepository = buildInviteRepository({
			getLatestByUserId: vi.fn().mockResolvedValue(buildInviteWithSession()),
		});
		const logger = buildLogger();
		const getPaymentLink = createGetPaymentLink({
			inviteRepository,
			userRepository: buildUserRepository(),
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			stripeGateway,
			logger,
		});

		const result = await getPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({
			status: "success",
			url: "https://example.com/invite/token_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/checkout",
		});
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.get_payment_link.session_check_failed",
				details: expect.objectContaining({
					inviteId: asInviteId("inv-1"),
					sessionId: TEST_SESSION_ID,
					error: "Stripe API unavailable",
					fallbackCheckoutUrl:
						"https://example.com/invite/token_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/checkout",
				}),
			}),
		);
	});

	it("falls back to generic URL when stripeGateway is not provided", async () => {
		const inviteRepository = buildInviteRepository({
			getLatestByUserId: vi.fn().mockResolvedValue(buildInviteWithSession()),
		});
		const logger = buildLogger();
		const getPaymentLink = createGetPaymentLink({
			inviteRepository,
			userRepository: buildUserRepository(),
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await getPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({
			status: "success",
			url: "https://example.com/invite/token_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/checkout",
		});
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.get_payment_link.fallback_checkout_url_generated",
				details: expect.objectContaining({
					reason: "stripe_gateway_unavailable",
					fallbackCheckoutUrl:
						"https://example.com/invite/token_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/checkout",
				}),
			}),
		);
	});

	it("skips session check when invite has no stripeCheckoutSessionId", async () => {
		const stripeGateway = buildStripeGateway();
		const getPaymentLink = createGetPaymentLink({
			inviteRepository: buildInviteRepository(),
			userRepository: buildUserRepository(),
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			stripeGateway,
			logger: buildLogger(),
		});

		const result = await getPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({
			status: "success",
			url: "https://example.com/invite/token_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/checkout",
		});
		expect(stripeGateway.getCheckoutSession).not.toHaveBeenCalled();
	});
});
