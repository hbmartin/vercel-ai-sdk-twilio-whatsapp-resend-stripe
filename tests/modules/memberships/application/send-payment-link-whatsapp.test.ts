import { describe, expect, it, vi } from "vitest";
import { asUserId } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import type { InviteRepository } from "@/modules/memberships/application/ports/invite-repository";
import type { MembershipMessenger } from "@/modules/memberships/application/ports/membership-messenger";
import type { StripeGateway } from "@/modules/memberships/application/ports/stripe-gateway";
import { createSendPaymentLinkWhatsApp } from "@/modules/memberships/application/use-cases/send-payment-link-whatsapp";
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

function buildMessenger(
	overrides: Partial<MembershipMessenger> = {},
): MembershipMessenger {
	return {
		sendMessage: vi.fn().mockResolvedValue(undefined),
		getErrorMetadata: vi.fn().mockReturnValue(undefined),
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

describe("createSendPaymentLinkWhatsApp", () => {
	it("sends payment link and marks user payment_link_sent", async () => {
		const inviteRepository = buildInviteRepository();
		const userRepository = buildUserRepository();
		const messenger = buildMessenger();
		const logger = buildLogger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository,
			userRepository,
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			brandName: "BRANDY",
			trialDays: 14,
			checkoutSessionExpiryHours: 12,
			logger,
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toMatchObject({
			status: "success",
			url: expect.stringContaining("/invite/"),
		});
		expect(messenger.sendMessage).toHaveBeenCalledWith(
			expect.objectContaining({
				to: "+15555550123",
				response: expect.stringContaining("BRANDY"),
			}),
		);
		const messagePayload = vi.mocked(messenger.sendMessage).mock.calls[0]?.[0];
		expect(messagePayload).toBeDefined();
		expect(messagePayload?.response).toContain("14-day free access pass");
		expect(messagePayload?.response).toContain("expires in 12 hours");
		expect(messagePayload?.response).toContain(
			"/invite/token_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/checkout",
		);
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
			event: "memberships.send_payment_link_whatsapp.started",
			details: {
				userId: asUserId("user-1"),
			},
		});
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.send_payment_link_whatsapp.send_attempt_started",
				details: expect.objectContaining({
					userId: asUserId("user-1"),
					inviteId: asInviteId("inv-1"),
				}),
			}),
		);
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.send_payment_link_whatsapp.send_attempt_succeeded",
				details: expect.objectContaining({
					userId: asUserId("user-1"),
					inviteId: asInviteId("inv-1"),
				}),
			}),
		);
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.send_payment_link_whatsapp.completed",
				details: expect.objectContaining({
					userId: asUserId("user-1"),
					inviteId: asInviteId("inv-1"),
					outcome: "success",
					durationMs: expect.any(Number),
				}),
			}),
		);
	});

	it("updates user status before sending whatsapp message", async () => {
		const callOrder: string[] = [];
		const userRepository = buildUserRepository({
			updateStatusIfCurrent: vi.fn().mockImplementation(() => {
				callOrder.push(
					"userRepository.updateStatusIfCurrent.payment_link_sending",
				);
				return Promise.resolve({ outcome: "updated" });
			}),
			update: vi.fn().mockImplementation((params) => {
				callOrder.push(`userRepository.update.${params.status}`);
				return Promise.resolve({
					outcome: "updated",
					previous: {},
					updated: {},
				});
			}),
		});
		const messenger = buildMessenger({
			sendMessage: vi.fn().mockImplementation(() => {
				callOrder.push("messenger.sendMessage");
				return Promise.resolve(undefined);
			}),
		});
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository,
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger: buildLogger(),
		});

		await sendPaymentLink({ userId: asUserId("user-1") });

		expect(callOrder).toEqual([
			"userRepository.updateStatusIfCurrent.payment_link_sending",
			"messenger.sendMessage",
			"userRepository.update.payment_link_sent",
		]);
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
		const messenger = buildMessenger();
		const logger = buildLogger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository,
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({ status: "failure", error: "user_blocked" });
		expect(messenger.sendMessage).not.toHaveBeenCalled();
		expect(logger.warn).toHaveBeenCalledWith({
			event: "memberships.send_payment_link_whatsapp.user_blocked",
			details: {
				userId: asUserId("user-1"),
				status: "active",
			},
		});
	});

	it("logs warning when no invite is found", async () => {
		const inviteRepository = buildInviteRepository({
			getLatestByUserId: vi.fn().mockResolvedValue(null),
		});
		const logger = buildLogger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository,
			userRepository: buildUserRepository(),
			messenger: buildMessenger(),
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({ status: "failure", error: "invite_not_found" });
		expect(logger.warn).toHaveBeenCalledWith({
			event: "memberships.send_payment_link_whatsapp.invite_not_found",
			details: {
				userId: asUserId("user-1"),
			},
		});
	});

	it("emits completed summary log when message send fails", async () => {
		const userRepository = buildUserRepository();
		const messenger = buildMessenger({
			sendMessage: vi.fn().mockRejectedValue(new Error("Twilio timeout")),
		});
		const logger = buildLogger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository,
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({ status: "failure", error: "Twilio timeout" });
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
			status: "pre_payment",
		});
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.send_payment_link_whatsapp.failed",
				details: expect.objectContaining({
					error: "Twilio timeout",
				}),
			}),
		);
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.send_payment_link_whatsapp.completed",
				details: expect.objectContaining({
					userId: asUserId("user-1"),
					outcome: "failure",
					reason: "send_failed",
					durationMs: expect.any(Number),
				}),
			}),
		);
	});

	it("restores payment_link_sent when resend fails", async () => {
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
				status: "payment_link_sent",
			}),
		});
		const messenger = buildMessenger({
			sendMessage: vi.fn().mockRejectedValue(new Error("Transient outage")),
		});
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository,
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger: buildLogger(),
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({
			status: "failure",
			error: "Transient outage",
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
	});

	it("recovers from stale payment_link_sending status", async () => {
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
				status: "payment_link_sending",
			}),
		});
		const messenger = buildMessenger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository,
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger: buildLogger(),
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toMatchObject({ status: "success" });
		expect(messenger.sendMessage).toHaveBeenCalled();
		expect(userRepository.updateStatusIfCurrent).toHaveBeenCalledWith({
			id: asUserId("user-1"),
			newStatus: "payment_link_sending",
			expectedCurrentStatuses: [
				"pre_payment",
				"payment_link_sent",
				"payment_link_sending",
			],
		});
	});

	it("returns success when message sent but post-send status update fails", async () => {
		const userRepository = buildUserRepository({
			update: vi
				.fn()
				.mockRejectedValue(new Error("Transient DB write failure")),
		});
		const messenger = buildMessenger();
		const logger = buildLogger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository,
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toMatchObject({
			status: "success",
			url: expect.stringContaining("/invite/"),
		});
		expect(messenger.sendMessage).toHaveBeenCalled();
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event:
					"memberships.send_payment_link_whatsapp.post_send_status_update_failed",
				details: expect.objectContaining({
					userId: asUserId("user-1"),
					error: "Transient DB write failure",
				}),
			}),
		);
		expect(logger.error).not.toHaveBeenCalled();
	});

	it("returns failure when status transition is contested (race)", async () => {
		const userRepository = buildUserRepository({
			updateStatusIfCurrent: vi
				.fn()
				.mockResolvedValue({ outcome: "not_updated" }),
		});
		const messenger = buildMessenger();
		const logger = buildLogger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository,
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({
			status: "failure",
			error: "status_transition_contested",
		});
		expect(messenger.sendMessage).not.toHaveBeenCalled();
		expect(logger.warn).toHaveBeenCalledWith({
			event:
				"memberships.send_payment_link_whatsapp.status_transition_contested",
			details: {
				userId: asUserId("user-1"),
				inviteId: asInviteId("inv-1"),
			},
		});
	});

	it("returns failure when userRepository.getById throws", async () => {
		const userRepository = buildUserRepository({
			getById: vi.fn().mockRejectedValue(new Error("DB connection lost")),
		});
		const logger = buildLogger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository,
			messenger: buildMessenger(),
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({
			status: "failure",
			error: "DB connection lost",
		});
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event:
					"memberships.send_payment_link_whatsapp.unexpected_infrastructure_error",
				details: expect.objectContaining({
					userId: asUserId("user-1"),
					error: "DB connection lost",
				}),
			}),
		);
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.send_payment_link_whatsapp.completed",
				details: expect.objectContaining({
					outcome: "failure",
					reason: "infrastructure_error",
				}),
			}),
		);
	});

	it("returns failure when updateStatusIfCurrent throws", async () => {
		const userRepository = buildUserRepository({
			updateStatusIfCurrent: vi
				.fn()
				.mockRejectedValue(new Error("DB query timeout")),
		});
		const messenger = buildMessenger();
		const logger = buildLogger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository,
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({
			status: "failure",
			error: "DB query timeout",
		});
		expect(messenger.sendMessage).not.toHaveBeenCalled();
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event:
					"memberships.send_payment_link_whatsapp.unexpected_infrastructure_error",
				details: expect.objectContaining({
					userId: asUserId("user-1"),
					error: "DB query timeout",
				}),
			}),
		);
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.send_payment_link_whatsapp.completed",
				details: expect.objectContaining({
					outcome: "failure",
					reason: "infrastructure_error",
				}),
			}),
		);
	});

	it("sends no-trial message when trialDays is 0", async () => {
		const messenger = buildMessenger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository: buildUserRepository(),
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			brandName: "BRANDY",
			trialDays: 0,
			logger: buildLogger(),
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toMatchObject({ status: "success" });
		const messagePayload = vi.mocked(messenger.sendMessage).mock.calls[0]?.[0];
		expect(messagePayload?.response).not.toContain("free access pass");
		expect(messagePayload?.response).toContain("Get started here:");
		expect(messagePayload?.response).toContain(
			"/invite/token_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/checkout",
		);
	});

	it("uses 30-day default when trialDays is undefined", async () => {
		const messenger = buildMessenger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository: buildUserRepository(),
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger: buildLogger(),
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toMatchObject({ status: "success" });
		const messagePayload = vi.mocked(messenger.sendMessage).mock.calls[0]?.[0];
		expect(messagePayload?.response).toContain("30-day free access pass");
	});

	it("prefers invite trialDaysOverride over configured trial days", async () => {
		const inviteRepository = buildInviteRepository({
			getLatestByUserId: vi.fn().mockResolvedValue({
				...buildInviteWithSession(),
				stripeCheckoutSessionId: null,
				trialDaysOverride: 5,
			}),
		});
		const messenger = buildMessenger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository,
			userRepository: buildUserRepository(),
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			trialDays: 30,
			logger: buildLogger(),
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toMatchObject({ status: "success" });
		const messagePayload = vi.mocked(messenger.sendMessage).mock.calls[0]?.[0];
		expect(messagePayload?.response).toContain("5-day free access pass");
		expect(messagePayload?.response).not.toContain("30-day free access pass");
	});

	it("rolls back to pre_payment when send fails from payment_link_sending status", async () => {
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
				status: "payment_link_sending",
			}),
		});
		const messenger = buildMessenger({
			sendMessage: vi.fn().mockRejectedValue(new Error("send error")),
		});
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository,
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger: buildLogger(),
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({ status: "failure", error: "send error" });
		expect(userRepository.update).toHaveBeenCalledWith({
			id: asUserId("user-1"),
			status: "pre_payment",
		});
	});

	it("logs warning when status rollback fails after send failure", async () => {
		const userRepository = buildUserRepository({
			update: vi.fn().mockRejectedValue(new Error("rollback DB error")),
		});
		const messenger = buildMessenger({
			sendMessage: vi.fn().mockRejectedValue(new Error("send error")),
		});
		const logger = buildLogger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository,
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({ status: "failure", error: "send error" });
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.send_payment_link_whatsapp.status_rollback_failed",
				details: expect.objectContaining({
					userId: asUserId("user-1"),
					inviteId: asInviteId("inv-1"),
					rollbackStatus: "pre_payment",
					error: "rollback DB error",
				}),
			}),
		);
	});

	it("logs warning with stringified error when rollback fails with non-Error", async () => {
		const userRepository = buildUserRepository({
			update: vi.fn().mockRejectedValue("raw rollback failure"),
		});
		const messenger = buildMessenger({
			sendMessage: vi.fn().mockRejectedValue(new Error("send error")),
		});
		const logger = buildLogger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository,
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({ status: "failure", error: "send error" });
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.send_payment_link_whatsapp.status_rollback_failed",
				details: expect.objectContaining({
					error: "raw rollback failure",
				}),
			}),
		);
	});

	it("stringifies non-Error thrown by messenger", async () => {
		const messenger = buildMessenger({
			sendMessage: vi.fn().mockRejectedValue("raw messenger failure"),
		});
		const logger = buildLogger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository: buildUserRepository(),
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({
			status: "failure",
			error: "raw messenger failure",
		});
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.send_payment_link_whatsapp.failed",
				details: expect.objectContaining({
					error: "raw messenger failure",
				}),
			}),
		);
	});

	it("stringifies non-Error infrastructure error", async () => {
		const userRepository = buildUserRepository({
			getById: vi.fn().mockRejectedValue("raw infra failure"),
		});
		const logger = buildLogger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository,
			messenger: buildMessenger(),
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({ status: "failure", error: "raw infra failure" });
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event:
					"memberships.send_payment_link_whatsapp.unexpected_infrastructure_error",
				details: expect.objectContaining({
					error: "raw infra failure",
				}),
			}),
		);
	});

	it("stringifies non-Error in post-send status update failure", async () => {
		const userRepository = buildUserRepository({
			update: vi.fn().mockRejectedValue("raw status update failure"),
		});
		const messenger = buildMessenger();
		const logger = buildLogger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository,
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toMatchObject({ status: "success" });
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event:
					"memberships.send_payment_link_whatsapp.post_send_status_update_failed",
				details: expect.objectContaining({
					error: "raw status update failure",
				}),
			}),
		);
	});

	it("caps checkoutSessionExpiryHours at max and falls back on zero", async () => {
		const messenger = buildMessenger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository: buildUserRepository(),
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			checkoutSessionExpiryHours: 0,
			logger: buildLogger(),
		});

		await sendPaymentLink({ userId: asUserId("user-1") });

		const messagePayload = vi.mocked(messenger.sendMessage).mock.calls[0]?.[0];
		expect(messagePayload?.response).toContain("expires in 24 hours");
	});

	it("caps checkoutSessionExpiryHours at max when exceeding limit", async () => {
		const messenger = buildMessenger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository: buildUserRepository(),
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			checkoutSessionExpiryHours: 999,
			logger: buildLogger(),
		});

		await sendPaymentLink({ userId: asUserId("user-1") });

		const messagePayload = vi.mocked(messenger.sendMessage).mock.calls[0]?.[0];
		expect(messagePayload?.response).toContain("expires in 24 hours");
	});

	it("falls back to 30-day default when trialDays is negative", async () => {
		const messenger = buildMessenger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository: buildUserRepository(),
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			trialDays: -5,
			logger: buildLogger(),
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toMatchObject({ status: "success" });
		const messagePayload = vi.mocked(messenger.sendMessage).mock.calls[0]?.[0];
		expect(messagePayload?.response).toContain("30-day free access pass");
	});

	it("returns failure when user is not found", async () => {
		const userRepository = buildUserRepository({
			getById: vi.fn().mockResolvedValue(null),
		});
		const messenger = buildMessenger();
		const logger = buildLogger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository,
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({ status: "failure", error: "user_not_found" });
		expect(messenger.sendMessage).not.toHaveBeenCalled();
		expect(logger.warn).toHaveBeenCalledWith({
			event: "memberships.send_payment_link_whatsapp.user_not_found",
			details: { userId: asUserId("user-1") },
		});
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.send_payment_link_whatsapp.completed",
				details: expect.objectContaining({
					outcome: "failure",
					reason: "user_not_found",
				}),
			}),
		);
	});

	it("returns failure for revoked users", async () => {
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
				status: "revoked",
			}),
		});
		const messenger = buildMessenger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository,
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger: buildLogger(),
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({ status: "failure", error: "user_blocked" });
		expect(messenger.sendMessage).not.toHaveBeenCalled();
	});

	it("returns failure for expired users", async () => {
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
				status: "expired",
			}),
		});
		const messenger = buildMessenger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository: buildInviteRepository(),
			userRepository,
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger: buildLogger(),
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({ status: "failure", error: "user_blocked" });
		expect(messenger.sendMessage).not.toHaveBeenCalled();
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
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository,
			userRepository,
			messenger: buildMessenger(),
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({ status: "failure", error: "invite_revoked" });
		expect(userRepository.update).toHaveBeenCalledWith({
			id: asUserId("user-1"),
			status: "revoked",
		});
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.send_payment_link_whatsapp.invite_revoked",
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
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository,
			userRepository,
			messenger: buildMessenger(),
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			logger,
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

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
				event: "memberships.send_payment_link_whatsapp.invite_completed",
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
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository,
			userRepository,
			messenger: buildMessenger(),
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({ status: "failure", error: "invite_expired" });
		expect(userRepository.update).toHaveBeenCalledWith({
			id: asUserId("user-1"),
			status: "expired",
		});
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
		const messenger = buildMessenger();
		const logger = buildLogger();
		const sendPaymentLink = createSendPaymentLinkWhatsApp({
			inviteRepository,
			userRepository: buildUserRepository(),
			messenger,
			clock: { now: () => new Date("2026-02-01T00:00:00Z") },
			baseUrl: "https://example.com",
			stripeGateway,
			logger,
		});

		const result = await sendPaymentLink({ userId: asUserId("user-1") });

		expect(result).toEqual({
			status: "success",
			url: "https://checkout.stripe.com/existing-session",
		});
		expect(messenger.sendMessage).toHaveBeenCalled();
		expect(stripeGateway.getCheckoutSession).toHaveBeenCalledWith(
			TEST_SESSION_ID,
		);
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.send_payment_link_whatsapp.existing_session_reused",
				details: expect.objectContaining({
					inviteId: asInviteId("inv-1"),
					sessionId: TEST_SESSION_ID,
				}),
			}),
		);
	});
});
