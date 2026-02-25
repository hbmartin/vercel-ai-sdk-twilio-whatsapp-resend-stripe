import { describe, expect, it, vi } from "vitest";
import type { EmailGateway } from "@/modules/email";
import { InviteEmailTemplate } from "@/modules/email";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { asUserId } from "@/modules/kernel/domain/ids";
import type { Logger } from "@/modules/kernel/observability";
import type { InviteRepository } from "@/modules/memberships/application/ports/invite-repository";
import type { SubscriptionRepository } from "@/modules/memberships/application/ports/subscription-repository";
import { createCreateInvite } from "@/modules/memberships/application/use-cases/create-invite";
import { UserAlreadyExistsError } from "@/modules/memberships/domain";
import {
	asInviteId,
	asInviteToken,
	asMembershipSubscriptionId,
	asMembershipTierId,
	asStripeCustomerId,
	asStripeSubscriptionId,
} from "@/modules/memberships/domain/ids";
import type { MembershipInviteWithToken } from "@/modules/memberships/domain/invite";
import {
	DuplicateUserError,
	type ExternalRef,
	type ExternalServiceId,
	type UserRepository,
} from "@/modules/users";
import {
	asExternalRef,
	externalServiceIdSchema,
} from "@/modules/users/domain/external-service";

vi.mock("@/modules/email", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@/modules/email")>();
	return {
		...actual,
		InviteEmailTemplate: vi.fn(() => null),
	};
});

const EXTERNAL_REF = asExternalRef("external-1");
const EXTERNAL_SOURCE = externalServiceIdSchema.parse("attio");

function createMockInviteWithToken(
	overrides: Partial<MembershipInviteWithToken> = {},
): MembershipInviteWithToken {
	return {
		id: asInviteId("test-id"),
		userId: asUserId("user-123"),
		token: asInviteToken("a".repeat(48)),
		email: "test@example.com",
		name: "Test User",
		phone: "+15551234567",
		status: "pre_payment",
		stripeCustomerId: null,
		stripeCheckoutSessionId: null,
		trialDaysOverride: null,
		expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
		completedAt: null,
		revokedAt: null,
		createdAt: new Date(),
		createdBy: null,
		...overrides,
	};
}

function createMockInviteRepository(): InviteRepository {
	return {
		create: vi.fn(),
		getById: vi.fn(),
		getByToken: vi.fn(),
		getLatestByUserId: vi.fn().mockResolvedValue(null),
		getByEmail: vi.fn(),
		list: vi.fn(),
		revoke: vi.fn(),
		markCompleted: vi.fn(),
		updateStripeSession: vi.fn(),
		markExpired: vi.fn(),
	};
}

function createMockSubscriptionRepository(): SubscriptionRepository {
	return {
		create: vi.fn(),
		getById: vi.fn(),
		getByStripeSubscriptionId: vi.fn(),
		getByUserId: vi.fn().mockResolvedValue(null),
		getActiveByEmail: vi.fn(),
		update: vi.fn(),
		list: vi.fn(),
	};
}

function createMockUserRepository(): UserRepository {
	return {
		getByEmail: vi.fn().mockResolvedValue(null),
		getByPhone: vi.fn().mockResolvedValue(null),
		getById: vi.fn(),
		getCredentialsByEmail: vi.fn(),
		create: vi.fn().mockResolvedValue({
			id: asUserId("user-123"),
			name: "Test User",
			email: "test@example.com",
			phone: "+15551234567",
			kind: "external",
			status: "pre_payment",
			externalRef: EXTERNAL_REF,
			externalSource: EXTERNAL_SOURCE,
			lastExternalVerificationAt: new Date("2024-01-15T10:00:00Z"),
		}),
		update: vi.fn().mockResolvedValue({ outcome: "updated" }),
		delete: vi.fn(),
		deleteByIdReturningUser: vi.fn(),
		countUsers: vi.fn(),
		listPaginated: vi.fn(),
	};
}

function createMockClock(now = new Date()): Clock {
	return {
		now: vi.fn().mockReturnValue(now),
	};
}

function createMockEmailGateway(): EmailGateway {
	return {
		sendEmail: vi.fn().mockResolvedValue({ id: "email-id" }),
	};
}

function createMockLogger(): Logger {
	return {
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
		debug: vi.fn(),
	};
}

function createMockNotifyExternalInviteStatus() {
	return vi.fn().mockResolvedValue({ outcome: "synced" as const });
}

const DEFAULT_DEPS = {
	whatsappRedirectUrl: "https://example.com/whatsapp",
	whatsappQrCodeUrl: "https://example.com/qr.png",
	avatarName: "Fred",
	brandName: "Test Brand",
	brandImageUrl: "https://example.com/logo.png",
	brandHomepageUrl: "https://example.com",
};

const DEFAULT_INVITE_PARAMS: {
	email: "test@example.com";
	name: "Test User";
	phone: "+15551234567";
	externalRef: ExternalRef;
	externalSource: ExternalServiceId;
} = {
	email: "test@example.com",
	name: "Test User",
	phone: "+15551234567",
	externalRef: EXTERNAL_REF,
	externalSource: EXTERNAL_SOURCE,
};

describe("createInvite use case", () => {
	it("creates invite with a newly created external user", async () => {
		const now = new Date("2024-01-15T10:00:00Z");
		const expectedExpiresAt = new Date("2024-01-22T10:00:00Z");
		const createdUserId = asUserId("user-created");

		const createdInvite = createMockInviteWithToken({ userId: createdUserId });
		const inviteRepository = createMockInviteRepository();
		vi.mocked(inviteRepository.create).mockResolvedValue(createdInvite);
		const userRepository = createMockUserRepository();
		vi.mocked(userRepository.create).mockResolvedValue({
			id: createdUserId,
			name: "Test User",
			email: "test@example.com",
			phone: "+15551234567",
			kind: "external",
			status: "pre_payment",
			externalRef: EXTERNAL_REF,
			externalSource: EXTERNAL_SOURCE,
			lastExternalVerificationAt: now,
		});
		const clock = createMockClock(now);
		const emailGateway = createMockEmailGateway();
		const logger = createMockLogger();

		const createInvite = createCreateInvite({
			inviteRepository,
			userRepository,
			clock,
			inviteExpiryDays: 7,
			emailGateway,
			logger,
			...DEFAULT_DEPS,
		});

		const result = await createInvite(DEFAULT_INVITE_PARAMS);

		expect(result.invite).toEqual(createdInvite);
		expect(userRepository.create).toHaveBeenCalledWith({
			kind: "external",
			email: DEFAULT_INVITE_PARAMS.email,
			name: DEFAULT_INVITE_PARAMS.name,
			phone: DEFAULT_INVITE_PARAMS.phone,
			externalRef: EXTERNAL_REF,
			externalSource: EXTERNAL_SOURCE,
			lastExternalVerificationAt: now,
			status: "pre_payment",
		});
		expect(inviteRepository.create).toHaveBeenCalledWith({
			userId: createdUserId,
			expiresAt: expectedExpiresAt,
			createdBy: undefined,
			stripeCustomerId: undefined,
			trialDaysOverride: undefined,
		});
	});

	it("passes trialDaysOverride to invite repository", async () => {
		const createdInvite = createMockInviteWithToken();
		const inviteRepository = createMockInviteRepository();
		vi.mocked(inviteRepository.create).mockResolvedValue(createdInvite);
		const createInvite = createCreateInvite({
			inviteRepository,
			userRepository: createMockUserRepository(),
			clock: createMockClock(new Date("2024-01-15T10:00:00Z")),
			inviteExpiryDays: 7,
			emailGateway: createMockEmailGateway(),
			logger: createMockLogger(),
			...DEFAULT_DEPS,
		});

		await createInvite({
			...DEFAULT_INVITE_PARAMS,
			trialDaysOverride: 10,
		});

		expect(inviteRepository.create).toHaveBeenCalledWith(
			expect.objectContaining({
				trialDaysOverride: 10,
			}),
		);
	});

	it("reuses existing external user and marks it pre_payment", async () => {
		const now = new Date("2024-01-15T10:00:00Z");
		const existingUserId = asUserId("user-existing");
		const inviteRepository = createMockInviteRepository();
		vi.mocked(inviteRepository.create).mockResolvedValue(
			createMockInviteWithToken({ userId: existingUserId }),
		);
		const userRepository = createMockUserRepository();
		vi.mocked(userRepository.getByEmail).mockResolvedValue({
			id: existingUserId,
			name: "Old Name",
			email: "test@example.com",
			phone: "+15550000000",
			kind: "external",
			status: "active",
			externalRef: EXTERNAL_REF,
			externalSource: EXTERNAL_SOURCE,
			lastExternalVerificationAt: null,
		});
		const clock = createMockClock(now);

		const createInvite = createCreateInvite({
			inviteRepository,
			userRepository,
			clock,
			inviteExpiryDays: 7,
			emailGateway: createMockEmailGateway(),
			logger: createMockLogger(),
			...DEFAULT_DEPS,
		});

		await createInvite(DEFAULT_INVITE_PARAMS);

		expect(userRepository.create).not.toHaveBeenCalled();
		expect(userRepository.update).toHaveBeenCalledWith({
			id: existingUserId,
			name: "Test User",
			email: undefined,
			phone: "+15551234567",
			status: "pre_payment",
			lastExternalVerificationAt: now,
		});
		expect(inviteRepository.create).toHaveBeenCalledWith(
			expect.objectContaining({ userId: existingUserId }),
		);
	});

	it("throws UserAlreadyExistsError when existing email belongs to internal user", async () => {
		const userRepository = createMockUserRepository();
		vi.mocked(userRepository.getByEmail).mockResolvedValue({
			id: asUserId("internal-user"),
			name: "Internal User",
			email: "test@example.com",
			phone: "+15551234567",
			kind: "internal",
			status: "active",
		});

		const createInvite = createCreateInvite({
			inviteRepository: createMockInviteRepository(),
			userRepository,
			clock: createMockClock(),
			inviteExpiryDays: 7,
			emailGateway: createMockEmailGateway(),
			logger: createMockLogger(),
			...DEFAULT_DEPS,
		});

		await expect(createInvite(DEFAULT_INVITE_PARAMS)).rejects.toThrow(
			UserAlreadyExistsError,
		);
	});

	it("throws UserAlreadyExistsError when phone already exists", async () => {
		const userRepository = createMockUserRepository();
		vi.mocked(userRepository.getByPhone).mockResolvedValue({
			id: asUserId("phone-user"),
			name: "Phone User",
			email: "other@example.com",
			phone: "+15551234567",
			kind: "internal",
			status: "active",
		});

		const createInvite = createCreateInvite({
			inviteRepository: createMockInviteRepository(),
			userRepository,
			clock: createMockClock(),
			inviteExpiryDays: 7,
			emailGateway: createMockEmailGateway(),
			logger: createMockLogger(),
			...DEFAULT_DEPS,
		});

		await expect(createInvite(DEFAULT_INVITE_PARAMS)).rejects.toThrow(
			UserAlreadyExistsError,
		);
	});

	it("maps DuplicateUserError from create into UserAlreadyExistsError", async () => {
		const userRepository = createMockUserRepository();
		vi.mocked(userRepository.create).mockRejectedValue(
			new DuplicateUserError({
				email: "test@example.com",
				phone: "+15551234567",
				conflictField: "email",
			}),
		);

		const createInvite = createCreateInvite({
			inviteRepository: createMockInviteRepository(),
			userRepository,
			clock: createMockClock(),
			inviteExpiryDays: 7,
			emailGateway: createMockEmailGateway(),
			logger: createMockLogger(),
			...DEFAULT_DEPS,
		});

		await expect(createInvite(DEFAULT_INVITE_PARAMS)).rejects.toThrow(
			UserAlreadyExistsError,
		);
	});

	it("sends invite email with WhatsApp URL", async () => {
		const createdInvite = createMockInviteWithToken();
		const inviteRepository = createMockInviteRepository();
		vi.mocked(inviteRepository.create).mockResolvedValue(createdInvite);
		const userRepository = createMockUserRepository();
		const emailGateway = createMockEmailGateway();

		const createInvite = createCreateInvite({
			inviteRepository,
			userRepository,
			clock: createMockClock(new Date("2024-01-15T10:00:00Z")),
			inviteExpiryDays: 7,
			emailGateway,
			logger: createMockLogger(),
			...DEFAULT_DEPS,
		});

		await createInvite(DEFAULT_INVITE_PARAMS);

		expect(emailGateway.sendEmail).toHaveBeenCalledWith(
			expect.objectContaining({
				to: "test@example.com",
				subject: "You're in — Welcome to Test Brand",
			}),
		);
		expect(InviteEmailTemplate).toHaveBeenCalledWith(
			expect.objectContaining({
				recipientName: "Test User",
				whatsappUrl: "https://example.com/whatsapp",
				avatarName: "Fred",
			}),
		);
	});

	it("does not fail invite creation when email sending fails", async () => {
		const createdInvite = createMockInviteWithToken();
		const inviteRepository = createMockInviteRepository();
		vi.mocked(inviteRepository.create).mockResolvedValue(createdInvite);
		const userRepository = createMockUserRepository();
		const emailGateway = createMockEmailGateway();
		vi.mocked(emailGateway.sendEmail).mockRejectedValue(
			new Error("Email service unavailable"),
		);
		const logger = createMockLogger();
		const notifyExternalInviteStatus = createMockNotifyExternalInviteStatus();

		const createInvite = createCreateInvite({
			inviteRepository,
			userRepository,
			clock: createMockClock(),
			inviteExpiryDays: 7,
			emailGateway,
			notifyExternalInviteStatus,
			logger,
			...DEFAULT_DEPS,
		});

		const result = await createInvite(DEFAULT_INVITE_PARAMS);

		expect(result.invite).toEqual(createdInvite);
		expect(notifyExternalInviteStatus).not.toHaveBeenCalled();
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.create_invite.email_failed",
			}),
		);
	});

	it("reuses stripe customer from latest invite when no subscription exists", async () => {
		const customerId = asStripeCustomerId("cus_latest_123");
		const inviteRepository = createMockInviteRepository();
		vi.mocked(inviteRepository.getLatestByUserId).mockResolvedValue(
			createMockInviteWithToken({
				id: asInviteId("previous-invite-id"),
				stripeCustomerId: customerId,
			}),
		);
		vi.mocked(inviteRepository.create).mockResolvedValue(
			createMockInviteWithToken({
				stripeCustomerId: customerId,
			}),
		);

		const createInvite = createCreateInvite({
			inviteRepository,
			subscriptionRepository: createMockSubscriptionRepository(),
			userRepository: createMockUserRepository(),
			clock: createMockClock(),
			inviteExpiryDays: 7,
			emailGateway: createMockEmailGateway(),
			logger: createMockLogger(),
			...DEFAULT_DEPS,
		});

		await createInvite(DEFAULT_INVITE_PARAMS);

		expect(inviteRepository.create).toHaveBeenCalledWith(
			expect.objectContaining({
				stripeCustomerId: customerId,
			}),
		);
	});

	it("falls back to subscription stripe customer when latest invite has none", async () => {
		const customerId = asStripeCustomerId("cus_subscription_123");
		const userId = asUserId("user-123");
		const inviteRepository = createMockInviteRepository();
		vi.mocked(inviteRepository.getLatestByUserId).mockResolvedValue(
			createMockInviteWithToken({
				id: asInviteId("previous-invite-id"),
				userId,
				stripeCustomerId: null,
			}),
		);
		vi.mocked(inviteRepository.create).mockResolvedValue(
			createMockInviteWithToken({
				userId,
				stripeCustomerId: customerId,
			}),
		);
		const subscriptionRepository = createMockSubscriptionRepository();
		vi.mocked(subscriptionRepository.getByUserId).mockResolvedValue({
			id: asMembershipSubscriptionId("membership-subscription-1"),
			userId,
			inviteId: asInviteId("previous-invite-id"),
			stripeSubscriptionId: asStripeSubscriptionId("sub_123"),
			stripeCustomerId: customerId,
			stripeInvoiceId: null,
			stripeInvoiceUrl: null,
			status: "active",
			tierId: asMembershipTierId("standard"),
			currentPeriodStart: null,
			currentPeriodEnd: null,
			trialEnd: null,
			canceledAt: null,
			createdAt: new Date("2024-01-01T00:00:00Z"),
			updatedAt: new Date("2024-01-01T00:00:00Z"),
		});

		const createInvite = createCreateInvite({
			inviteRepository,
			subscriptionRepository,
			userRepository: createMockUserRepository(),
			clock: createMockClock(),
			inviteExpiryDays: 7,
			emailGateway: createMockEmailGateway(),
			logger: createMockLogger(),
			...DEFAULT_DEPS,
		});

		await createInvite(DEFAULT_INVITE_PARAMS);

		expect(subscriptionRepository.getByUserId).toHaveBeenCalledWith(userId);
		expect(inviteRepository.create).toHaveBeenCalledWith(
			expect.objectContaining({
				stripeCustomerId: customerId,
			}),
		);
	});

	it("prefers subscription stripe customer over invite when they disagree", async () => {
		const staleInviteCustomerId = asStripeCustomerId("cus_stale_invite");
		const subscriptionCustomerId = asStripeCustomerId("cus_active_sub");
		const userId = asUserId("user-123");
		const inviteRepository = createMockInviteRepository();
		vi.mocked(inviteRepository.getLatestByUserId).mockResolvedValue(
			createMockInviteWithToken({
				id: asInviteId("previous-invite-id"),
				userId,
				stripeCustomerId: staleInviteCustomerId,
			}),
		);
		vi.mocked(inviteRepository.create).mockResolvedValue(
			createMockInviteWithToken({
				userId,
				stripeCustomerId: subscriptionCustomerId,
			}),
		);
		const subscriptionRepository = createMockSubscriptionRepository();
		vi.mocked(subscriptionRepository.getByUserId).mockResolvedValue({
			id: asMembershipSubscriptionId("membership-subscription-1"),
			userId,
			inviteId: asInviteId("previous-invite-id"),
			stripeSubscriptionId: asStripeSubscriptionId("sub_123"),
			stripeCustomerId: subscriptionCustomerId,
			stripeInvoiceId: null,
			stripeInvoiceUrl: null,
			status: "active",
			tierId: asMembershipTierId("standard"),
			currentPeriodStart: null,
			currentPeriodEnd: null,
			trialEnd: null,
			canceledAt: null,
			createdAt: new Date("2024-01-01T00:00:00Z"),
			updatedAt: new Date("2024-01-01T00:00:00Z"),
		});
		const logger = createMockLogger();

		const createInvite = createCreateInvite({
			inviteRepository,
			subscriptionRepository,
			userRepository: createMockUserRepository(),
			clock: createMockClock(),
			inviteExpiryDays: 7,
			emailGateway: createMockEmailGateway(),
			logger,
			...DEFAULT_DEPS,
		});

		await createInvite(DEFAULT_INVITE_PARAMS);

		expect(inviteRepository.create).toHaveBeenCalledWith(
			expect.objectContaining({
				stripeCustomerId: subscriptionCustomerId,
			}),
		);
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.create_invite.stripe_customer_id_mismatch",
			}),
		);
	});

	it("updates external invite status after email succeeds", async () => {
		const createdInvite = createMockInviteWithToken();
		const notifyExternalInviteStatus = createMockNotifyExternalInviteStatus();
		const inviteRepository = createMockInviteRepository();
		vi.mocked(inviteRepository.create).mockResolvedValue(createdInvite);

		const createInvite = createCreateInvite({
			inviteRepository,
			userRepository: createMockUserRepository(),
			clock: createMockClock(),
			inviteExpiryDays: 7,
			emailGateway: createMockEmailGateway(),
			notifyExternalInviteStatus,
			logger: createMockLogger(),
			...DEFAULT_DEPS,
		});

		await createInvite(DEFAULT_INVITE_PARAMS);

		expect(notifyExternalInviteStatus).toHaveBeenCalledWith({
			externalRef: EXTERNAL_REF,
			externalSource: EXTERNAL_SOURCE,
		});
	});

	it("logs warn when external invite status update returns failed", async () => {
		const logger = createMockLogger();
		const notifyExternalInviteStatus = vi.fn().mockResolvedValue({
			outcome: "failed" as const,
			error: "Attio unavailable",
		});
		const inviteRepository = createMockInviteRepository();
		vi.mocked(inviteRepository.create).mockResolvedValue(
			createMockInviteWithToken(),
		);

		const createInvite = createCreateInvite({
			inviteRepository,
			userRepository: createMockUserRepository(),
			clock: createMockClock(),
			inviteExpiryDays: 7,
			emailGateway: createMockEmailGateway(),
			notifyExternalInviteStatus,
			logger,
			...DEFAULT_DEPS,
		});

		const result = await createInvite(DEFAULT_INVITE_PARAMS);

		expect(result.warning).toEqual({
			code: "external_status_update_failed",
			message: "Invite created, but external status sync failed.",
		});

		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.create_invite.external_status_update_failed",
			}),
		);
	});

	it("logs error when external invite status update throws", async () => {
		const logger = createMockLogger();
		const notifyExternalInviteStatus = vi
			.fn()
			.mockRejectedValue(new Error("Attio unavailable"));
		const inviteRepository = createMockInviteRepository();
		vi.mocked(inviteRepository.create).mockResolvedValue(
			createMockInviteWithToken(),
		);

		const createInvite = createCreateInvite({
			inviteRepository,
			userRepository: createMockUserRepository(),
			clock: createMockClock(),
			inviteExpiryDays: 7,
			emailGateway: createMockEmailGateway(),
			notifyExternalInviteStatus,
			logger,
			...DEFAULT_DEPS,
		});

		const result = await createInvite(DEFAULT_INVITE_PARAMS);

		expect(result.warning).toEqual({
			code: "external_status_update_failed",
			message: "Invite created, but external status sync failed.",
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.create_invite.external_status_update_failed",
			}),
		);
	});
});
