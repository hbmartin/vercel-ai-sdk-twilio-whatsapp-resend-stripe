import { describe, expect, it, vi } from "vitest";
import type { EmailGateway } from "@/modules/email";
import { normalizedEmailSchema } from "@/modules/kernel";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import { getNameFromEmail } from "@/modules/kernel/domain";
import { asUserId } from "@/modules/kernel/domain/ids";
import type { Logger } from "@/modules/kernel/observability";
import type { InviteRepository } from "@/modules/memberships/application/ports/invite-repository";
import type { MembershipTransactionRunner } from "@/modules/memberships/application/ports/membership-transaction-runner";
import type {
	StripeCheckoutSession,
	StripeGateway,
	StripeInvoice,
	StripeSubscription,
} from "@/modules/memberships/application/ports/stripe-gateway";
import type {
	CreateSubscriptionParams,
	SubscriptionRepository,
} from "@/modules/memberships/application/ports/subscription-repository";
import {
	createProcessCheckoutCompleted,
	type ProcessCheckoutCompletedDependencies,
} from "@/modules/memberships/application/use-cases/process-checkout-completed";
import {
	CheckoutSessionNotFoundError,
	InviteCheckoutSessionMismatchError,
	InvitedUserNotFoundError,
	InviteEmailMismatchError,
	InviteExpiredError,
	InviteNotFoundError,
	InviteRevokedError,
	StripeSubscriptionBillingPeriodMissingError,
	StripeSubscriptionCustomerMissingError,
} from "@/modules/memberships/domain/errors";
import {
	asInviteId,
	asInviteToken,
	asMembershipTierId,
	asStripeCheckoutSessionId,
	asStripeCustomerId,
	asStripeSubscriptionId,
	type MembershipTierId,
} from "@/modules/memberships/domain/ids";
import type { MembershipInvite } from "@/modules/memberships/domain/invite";
import type { MembershipSubscription } from "@/modules/memberships/domain/subscription";
import type { MembershipTier } from "@/modules/memberships/domain/tier";
import type { UserRepository } from "@/modules/users/application/ports/user-repository";

const buildLogger = (): Logger => ({
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
	debug: vi.fn(),
	child: vi.fn().mockReturnThis(),
});

const buildClock = (now: Date): Clock => ({
	now: vi.fn(() => now),
});

const buildEmailGateway = (): EmailGateway => ({
	sendEmail: vi.fn().mockResolvedValue({ id: "email-1" }),
});

const buildUserRepository = (
	overrides: Partial<UserRepository> = {},
): UserRepository => {
	const defaultEmail = normalizedEmailSchema.parse("member@example.com");
	const defaultUser = {
		id: asUserId("user-1"),
		name: getNameFromEmail(defaultEmail),
		email: defaultEmail,
		phone: "+15555550123",
		kind: "internal" as const,
		status: "active" as const,
	};
	return {
		getByEmail: vi.fn().mockResolvedValue(defaultUser),
		getByPhone: vi.fn().mockResolvedValue(null),
		getById: vi.fn().mockResolvedValue(null),
		getCredentialsByEmail: vi.fn().mockResolvedValue(null),
		create: vi.fn().mockResolvedValue(defaultUser),
		update: vi.fn().mockResolvedValue({
			outcome: "updated",
			previous: {
				...defaultUser,
				status: "pre_payment",
			},
			updated: defaultUser,
		}),
		updateStatusIfCurrent: vi.fn().mockResolvedValue({ outcome: "updated" }),
		delete: vi.fn().mockResolvedValue(false),
		deleteByIdReturningUser: vi.fn().mockResolvedValue(null),
		countUsers: vi.fn().mockResolvedValue(0),
		listPaginated: vi.fn().mockResolvedValue({ users: [], total: 0 }),
		...overrides,
	};
};

const buildInvite = (
	inviteTokenRaw: string,
	overrides: Partial<MembershipInvite> = {},
): MembershipInvite => ({
	id: asInviteId("invite-1"),
	userId: asUserId("user-1"),
	token: asInviteToken(inviteTokenRaw),
	email: "member@example.com",
	name: "Member",
	phone: "+15555550123",
	status: "pre_payment",
	stripeCustomerId: null,
	stripeCheckoutSessionId: asStripeCheckoutSessionId("cs_test_123"),
	trialDaysOverride: null,
	expiresAt: null,
	completedAt: null,
	revokedAt: null,
	createdAt: new Date("2026-01-01T00:00:00Z"),
	createdBy: null,
	...overrides,
});

const buildInviteRepository = (
	invite: MembershipInvite,
	overrides: Partial<InviteRepository> = {},
): InviteRepository => ({
	create: vi.fn().mockResolvedValue(invite),
	getById: vi.fn().mockResolvedValue(invite),
	getByToken: vi.fn().mockResolvedValue(invite),
	getByEmail: vi.fn().mockResolvedValue(invite),
	list: vi.fn().mockResolvedValue({ invites: [invite], total: 1 }),
	revoke: vi.fn().mockResolvedValue(invite),
	markCompleted: vi.fn().mockResolvedValue(invite),
	updateStripeSession: vi.fn().mockResolvedValue(invite),
	markExpired: vi.fn().mockResolvedValue(invite),
	...overrides,
});

const buildSubscriptionFromParams = (
	params: CreateSubscriptionParams,
): MembershipSubscription => ({
	id: params.id,
	userId: params.userId,
	inviteId: params.inviteId ?? null,
	stripeSubscriptionId: params.stripeSubscriptionId,
	stripeCustomerId: params.stripeCustomerId,
	stripeInvoiceId: params.stripeInvoiceId ?? null,
	stripeInvoiceUrl: params.stripeInvoiceUrl ?? null,
	status: params.status,
	tierId: params.tierId,
	currentPeriodStart: params.currentPeriodStart ?? null,
	currentPeriodEnd: params.currentPeriodEnd ?? null,
	trialEnd: params.trialEnd ?? null,
	canceledAt: null,
	createdAt: new Date("2026-01-01T00:00:00Z"),
	updatedAt: new Date("2026-01-01T00:00:00Z"),
});

const buildSubscriptionRepository = (
	overrides: Partial<SubscriptionRepository> = {},
): SubscriptionRepository => ({
	create: vi.fn().mockImplementation(buildSubscriptionFromParams),
	getById: vi.fn().mockResolvedValue(null),
	getByStripeSubscriptionId: vi.fn().mockResolvedValue(null),
	getByUserId: vi.fn().mockResolvedValue(null),
	getActiveByEmail: vi.fn().mockResolvedValue(null),
	update: vi.fn().mockResolvedValue(null),
	list: vi.fn().mockResolvedValue({ subscriptions: [], total: 0 }),
	...overrides,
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

const buildCheckoutSession = (
	inviteTokenRaw: string,
	tierIdRaw: string,
	overrides: Partial<StripeCheckoutSession> = {},
): StripeCheckoutSession => ({
	id: asStripeCheckoutSessionId("cs_test_123"),
	customerId: asStripeCustomerId("cus_test_123"),
	customerEmail: "member@example.com",
	customerPhone: "+15555550123",
	subscriptionId: asStripeSubscriptionId("sub_test_123"),
	status: "complete",
	metadata: { inviteToken: inviteTokenRaw, tierId: tierIdRaw },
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
	latestInvoiceId: "in_test_123",
	...overrides,
});

const buildInvoice = (): StripeInvoice => ({
	id: "in_test_123",
	hostedInvoiceUrl: "https://example.com/invoice",
	invoicePdf: null,
	status: "paid",
});

let idCounter = 0;
const buildIdGenerator = (): IdGenerator => ({
	generate: vi.fn(() => `sub-id-${++idCounter}`),
});

const buildDependencies = (
	overrides: Partial<ProcessCheckoutCompletedDependencies> = {},
): ProcessCheckoutCompletedDependencies => {
	const logger = buildLogger();
	const getTierById = vi
		.fn<(tierId: MembershipTierId) => Promise<MembershipTier | null>>()
		.mockResolvedValue(null);

	return {
		stripeGateway: buildStripeGateway(),
		transactionRunner: { run: vi.fn() },
		emailGateway: buildEmailGateway(),
		sendCheckoutReceipt: true,
		clock: buildClock(new Date("2026-01-01T00:00:00Z")),
		idGenerator: buildIdGenerator(),
		logger,
		getTierById,
		whatsappRedirectUrl: "https://example.com/whatsapp",
		whatsappQrCodeUrl: null,
		brandImageUrl: undefined,
		brandHomepageUrl: undefined,
		...overrides,
	};
};

describe("process checkout completed", () => {
	it("prefetches Stripe subscription and invoice before the transaction", async () => {
		const inviteTokenRaw = `token_${"a".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const invite = buildInvite(inviteTokenRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) => {
				expect(stripeGateway.getSubscription).toHaveBeenCalledTimes(1);
				expect(stripeGateway.getInvoice).toHaveBeenCalledTimes(1);
				return fn({ inviteRepository, subscriptionRepository, userRepository });
			}),
		};

		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result.success).toBe(true);
		expect(transactionRunner.run).toHaveBeenCalledTimes(1);
		expect(stripeGateway.getSubscription).toHaveBeenCalledWith(
			session.subscriptionId,
		);
		expect(stripeGateway.getInvoice).toHaveBeenCalledWith(
			stripeSubscription.latestInvoiceId,
		);
		expect(subscriptionRepository.create).toHaveBeenCalledWith(
			expect.objectContaining({
				stripeInvoiceId: stripeSubscription.latestInvoiceId,
				stripeInvoiceUrl: invoice.hostedInvoiceUrl,
			}),
		);
	});

	it("throws SubscriptionNotFoundError when the Stripe subscription is missing", async () => {
		const inviteTokenRaw = `token_${"b".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(null),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(),
		};
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);

		await expect(
			processCheckoutCompleted({ sessionId: session.id }),
		).rejects.toMatchObject({
			name: "SubscriptionNotFoundError",
			code: "not_found:subscription",
		});
		expect(transactionRunner.run).not.toHaveBeenCalled();
		expect(stripeGateway.getInvoice).not.toHaveBeenCalled();
	});

	it("uses a null invoice URL when no latest invoice is present", async () => {
		const inviteTokenRaw = `token_${"c".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const invite = buildInvite(inviteTokenRaw);
		const stripeSubscription = buildStripeSubscription({
			latestInvoiceId: null,
		});
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};

		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
		});
		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);

		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result.success).toBe(true);
		expect(stripeGateway.getInvoice).not.toHaveBeenCalled();
		const [createParams] =
			vi.mocked(subscriptionRepository.create).mock.calls[0] ?? [];
		expect(createParams).toBeDefined();
		expect(createParams?.stripeInvoiceId).toBeUndefined();
		expect(createParams?.stripeInvoiceUrl).toBeUndefined();
	});

	it("throws StripeSubscriptionCustomerMissingError when subscription has invalid customer data", async () => {
		const inviteTokenRaw = `token_${"d".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi
				.fn()
				.mockRejectedValue(
					new StripeSubscriptionCustomerMissingError(
						asStripeSubscriptionId("sub_test_123"),
					),
				),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(),
		};
		const logger = buildLogger();
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			logger,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);

		await expect(
			processCheckoutCompleted({ sessionId: session.id }),
		).rejects.toMatchObject({
			name: "StripeSubscriptionCustomerMissingError",
			code: "server_error:stripe_subscription_customer_missing",
		});
		expect(transactionRunner.run).not.toHaveBeenCalled();
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.process_checkout.stripe_subscription_data_error",
			}),
		);
	});

	it("throws StripeSubscriptionBillingPeriodMissingError when subscription has missing billing period", async () => {
		const inviteTokenRaw = `token_${"e".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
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
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(),
		};
		const logger = buildLogger();
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			logger,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);

		await expect(
			processCheckoutCompleted({ sessionId: session.id }),
		).rejects.toMatchObject({
			name: "StripeSubscriptionBillingPeriodMissingError",
			code: "server_error:stripe_subscription_billing_period_missing",
		});
		expect(transactionRunner.run).not.toHaveBeenCalled();
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.process_checkout.stripe_subscription_data_error",
			}),
		);
	});

	it("throws CheckoutSessionNotFoundError when session does not exist", async () => {
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(null),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(),
		};
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);

		await expect(
			processCheckoutCompleted({
				sessionId: asStripeCheckoutSessionId("cs_nonexistent"),
			}),
		).rejects.toBeInstanceOf(CheckoutSessionNotFoundError);
		expect(transactionRunner.run).not.toHaveBeenCalled();
	});

	it("returns success false when session status is not complete", async () => {
		const inviteTokenRaw = `token_${"f".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw, {
			status: "open",
		});
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(),
		};
		const logger = buildLogger();
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			logger,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result).toEqual({
			success: false,
			reason: "session_not_complete",
		});
		expect(transactionRunner.run).not.toHaveBeenCalled();
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.process_checkout.session_not_complete",
			}),
		);
	});

	it("returns success false when session metadata is missing inviteToken", async () => {
		const session = buildCheckoutSession("", "tier_basic", {
			metadata: { inviteToken: "", tierId: "tier_basic" },
		});
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(),
		};
		const logger = buildLogger();
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			logger,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result).toEqual({
			success: false,
			reason: "missing_metadata",
		});
		expect(transactionRunner.run).not.toHaveBeenCalled();
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.process_checkout.missing_metadata",
			}),
		);
	});

	it("returns success false when session metadata is missing tierId", async () => {
		const inviteTokenRaw = `token_${"u".repeat(32)}`;
		const session = buildCheckoutSession(inviteTokenRaw, "", {
			metadata: { inviteToken: inviteTokenRaw, tierId: "" },
		});
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(),
		};
		const logger = buildLogger();
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			logger,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result).toEqual({
			success: false,
			reason: "missing_metadata",
		});
		expect(transactionRunner.run).not.toHaveBeenCalled();
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.process_checkout.missing_metadata",
			}),
		);
	});

	it("returns success false when session metadata is invalid", async () => {
		const session = buildCheckoutSession("short-token", "tier_basic", {
			metadata: { inviteToken: "short-token", tierId: "tier_basic" },
		});
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(),
		};
		const logger = buildLogger();
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			logger,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result).toEqual({
			success: false,
			reason: "invalid_metadata",
		});
		expect(transactionRunner.run).not.toHaveBeenCalled();
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.process_checkout.invalid_metadata",
			}),
		);
	});

	it("returns success false when session is missing subscription ID", async () => {
		const inviteTokenRaw = `token_${"g".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw, {
			subscriptionId: null as unknown as typeof session.subscriptionId,
		});
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(),
		};
		const logger = buildLogger();
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			logger,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result).toEqual({
			success: false,
			reason: "missing_subscription_data",
		});
		expect(transactionRunner.run).not.toHaveBeenCalled();
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.process_checkout.missing_subscription_data",
			}),
		);
	});

	it("returns transaction_failed when transaction throws", async () => {
		const inviteTokenRaw = `token_${"v".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn().mockRejectedValue(new Error("db deadlock")),
		};
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result).toEqual({
			success: false,
			reason: "transaction_failed",
		});
	});

	it("returns stripeSubscriptionId on successful checkout", async () => {
		const inviteTokenRaw = `token_${"z".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const invite = buildInvite(inviteTokenRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({
			sessionId: session.id,
		});

		expect(result.success).toBe(true);
		if (result.success) {
			expect(result.stripeSubscriptionId).toBe(session.subscriptionId);
		}
	});

	it("throws InviteNotFoundError when invite does not exist", async () => {
		const inviteTokenRaw = `token_${"h".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const inviteRepository = buildInviteRepository(
			buildInvite(inviteTokenRaw),
			{
				getByToken: vi.fn().mockResolvedValue(null),
			},
		);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);

		await expect(
			processCheckoutCompleted({ sessionId: session.id }),
		).rejects.toBeInstanceOf(InviteNotFoundError);
	});

	it("throws InviteCheckoutSessionMismatchError when invite is linked to a different non-null checkout session", async () => {
		const inviteTokenRaw = `token_${"hm".repeat(16)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const invite = buildInvite(inviteTokenRaw, {
			stripeCheckoutSessionId: asStripeCheckoutSessionId("cs_linked_elsewhere"),
		});
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);

		await expect(
			processCheckoutCompleted({ sessionId: session.id }),
		).rejects.toBeInstanceOf(InviteCheckoutSessionMismatchError);
		expect(subscriptionRepository.create).not.toHaveBeenCalled();
		expect(inviteRepository.markCompleted).not.toHaveBeenCalled();
		expect(userRepository.update).not.toHaveBeenCalled();
	});

	it("reconciles when invite has no persisted checkout session id", async () => {
		const inviteTokenRaw = `token_${"hn".repeat(16)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const invite = buildInvite(inviteTokenRaw, {
			stripeCheckoutSessionId: null,
		});
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const logger = buildLogger();
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			logger,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);

		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result.success).toBe(true);
		expect(subscriptionRepository.create).toHaveBeenCalledTimes(1);
		expect(inviteRepository.markCompleted).toHaveBeenCalledWith(
			expect.objectContaining({
				inviteId: invite.id,
			}),
		);
		expect(userRepository.update).toHaveBeenCalledWith({
			id: invite.userId,
			status: "active",
		});
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event:
					"memberships.process_checkout.invite_checkout_session_null_reconciled",
				details: expect.objectContaining({
					inviteId: invite.id,
					inviteToken: inviteTokenRaw,
					actualSessionId: session.id,
				}),
			}),
		);
	});

	it("returns success true and skips processing when invite is already completed", async () => {
		const inviteTokenRaw = `token_${"i".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const invite = buildInvite(inviteTokenRaw, { status: "active" });
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const logger = buildLogger();
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			logger,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result.success).toBe(true);
		expect(result.userId).toBeUndefined();
		expect(result.subscriptionId).toBeUndefined();
		expect(subscriptionRepository.create).not.toHaveBeenCalled();
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.process_checkout.invite_already_completed",
			}),
		);
	});

	it("throws InviteRevokedError when invite is revoked", async () => {
		const inviteTokenRaw = `token_${"r".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const invite = buildInvite(inviteTokenRaw, {
			status: "revoked",
			revokedAt: new Date("2025-12-31T00:00:00Z"),
		});
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const logger = buildLogger();
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			logger,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);

		await expect(
			processCheckoutCompleted({ sessionId: session.id }),
		).rejects.toBeInstanceOf(InviteRevokedError);
		expect(subscriptionRepository.create).not.toHaveBeenCalled();
		expect(inviteRepository.markCompleted).not.toHaveBeenCalled();
		expect(userRepository.update).not.toHaveBeenCalled();
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.process_checkout.invite_revoked",
			}),
		);
	});

	it("throws InviteExpiredError when invite is expired", async () => {
		const inviteTokenRaw = `token_${"q".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const invite = buildInvite(inviteTokenRaw, {
			expiresAt: new Date("2025-12-31T00:00:00Z"),
		});
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const logger = buildLogger();
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			logger,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);

		await expect(
			processCheckoutCompleted({ sessionId: session.id }),
		).rejects.toBeInstanceOf(InviteExpiredError);
		expect(subscriptionRepository.create).not.toHaveBeenCalled();
		expect(inviteRepository.markCompleted).not.toHaveBeenCalled();
		expect(userRepository.update).not.toHaveBeenCalled();
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.process_checkout.invite_expired",
			}),
		);
	});

	it("throws InviteEmailMismatchError when customer email does not match invite email", async () => {
		const inviteTokenRaw = `token_${"j".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw, {
			customerEmail: "different@example.com",
		});
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const invite = buildInvite(inviteTokenRaw);
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);

		await expect(
			processCheckoutCompleted({ sessionId: session.id }),
		).rejects.toBeInstanceOf(InviteEmailMismatchError);
	});

	it("uses invite email when session customerEmail is null", async () => {
		const inviteTokenRaw = `token_${"z".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw, {
			customerEmail: null,
		});
		const invite = buildInvite(inviteTokenRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result.success).toBe(true);
		expect(subscriptionRepository.create).toHaveBeenCalledWith(
			expect.objectContaining({
				userId: invite.userId,
			}),
		);
	});

	it("uses invite phone when session phone is not available", async () => {
		const inviteTokenRaw = `token_${"l".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw, {
			customerPhone: null,
		});
		const invite = buildInvite(inviteTokenRaw, { phone: "+15555559999" });
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const whatsappMessenger = {
			sendMessage: vi.fn().mockResolvedValue(undefined),
			getErrorMetadata: vi.fn().mockReturnValue(undefined),
		};
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			whatsappMessenger,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result.success).toBe(true);
		expect(whatsappMessenger.sendMessage).toHaveBeenCalledWith(
			expect.objectContaining({
				to: "+15555559999",
			}),
		);
	});

	it("falls back to invite phone and logs warning when session phone is invalid", async () => {
		const inviteTokenRaw = `token_${"q".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw, {
			customerPhone: "(555) 555-9999",
		});
		const invite = buildInvite(inviteTokenRaw, { phone: "+15555559999" });
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const whatsappMessenger = {
			sendMessage: vi.fn().mockResolvedValue(undefined),
			getErrorMetadata: vi.fn().mockReturnValue(undefined),
		};
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const logger = buildLogger();
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			whatsappMessenger,
			logger,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result.success).toBe(true);
		expect(whatsappMessenger.sendMessage).toHaveBeenCalledWith(
			expect.objectContaining({
				to: "+15555559999",
			}),
		);
		expect(logger.warn).toHaveBeenCalledWith({
			event: "memberships.process_checkout.invalid_stripe_phone",
			details: {
				stripePhone: "(555) 555-9999",
				fallbackPhone: "+15555559999",
			},
		});
	});

	it("marks invited user active after successful checkout", async () => {
		const inviteTokenRaw = `token_${"m".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const invite = buildInvite(inviteTokenRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository({
			update: vi.fn().mockResolvedValue({
				outcome: "updated",
				previous: {
					id: invite.userId,
					name: invite.name,
					email: invite.email,
					phone: invite.phone,
					kind: "external",
					status: "pre_payment",
					externalSource: "attio",
					externalRef: "ref-1",
					lastExternalVerificationAt: null,
				},
				updated: {
					id: invite.userId,
					name: invite.name,
					email: invite.email,
					phone: invite.phone,
					kind: "external",
					status: "active",
					externalSource: "attio",
					externalRef: "ref-1",
					lastExternalVerificationAt: null,
				},
			}),
		});
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result.success).toBe(true);
		expect(userRepository.update).toHaveBeenCalledWith({
			id: invite.userId,
			status: "active",
		});
		expect(result.userId).toBe(invite.userId);
	});

	it("throws when invited user cannot be updated to active", async () => {
		const inviteTokenRaw = `token_${"z".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const invite = buildInvite(inviteTokenRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository({
			update: vi.fn().mockResolvedValue({ outcome: "not_found" }),
		});
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);

		await expect(
			processCheckoutCompleted({ sessionId: session.id }),
		).rejects.toBeInstanceOf(InvitedUserNotFoundError);
	});

	it("sends welcome email when tier, whatsappRedirectUrl, and email are present", async () => {
		const inviteTokenRaw = `token_${"n".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const invite = buildInvite(inviteTokenRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const emailGateway = buildEmailGateway();
		const tier: MembershipTier = {
			id: asMembershipTierId("tier_basic"),
			name: "Basic Tier",
			displayPrice: "$100/year",
			billingPeriod: "annual",
			trialDays: 7,
			benefits: ["Benefit 1"],
			stripePriceId: "price_basic",
		};
		const getTierById = vi.fn().mockResolvedValue(tier);
		const logger = buildLogger();
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			emailGateway,
			getTierById,
			whatsappRedirectUrl: "https://example.com/whatsapp",
			whatsappQrCodeUrl: "https://example.com/qr.png",
			brandImageUrl: "https://example.com/logo.png",
			brandHomepageUrl: "https://example.com",
			logger,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result.success).toBe(true);
		expect(emailGateway.sendEmail).toHaveBeenCalledWith(
			expect.objectContaining({
				to: expect.stringContaining("@"),
				subject: "Welcome to Basic Tier",
			}),
		);
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.process_checkout.welcome_email_sent",
			}),
		);
	});

	it("skips welcome email when sendCheckoutReceipt is false", async () => {
		const inviteTokenRaw = `token_${"r".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const invite = buildInvite(inviteTokenRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const emailGateway = buildEmailGateway();
		const getTierById = vi.fn();
		const logger = buildLogger();
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			emailGateway,
			getTierById,
			sendCheckoutReceipt: false,
			logger,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result.success).toBe(true);
		expect(emailGateway.sendEmail).not.toHaveBeenCalled();
		expect(getTierById).not.toHaveBeenCalled();
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.process_checkout.welcome_email_skipped",
				details: expect.objectContaining({
					reason: "send_checkout_receipt_disabled",
				}),
			}),
		);
	});

	it("logs error but does not fail when welcome email sending fails", async () => {
		const inviteTokenRaw = `token_${"o".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const invite = buildInvite(inviteTokenRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const emailGateway: EmailGateway = {
			sendEmail: vi.fn().mockRejectedValue(new Error("Email service down")),
		};
		const tier: MembershipTier = {
			id: asMembershipTierId("tier_basic"),
			name: "Basic Tier",
			displayPrice: "$100/year",
			billingPeriod: "annual",
			trialDays: 7,
			benefits: ["Benefit 1"],
			stripePriceId: "price_basic",
		};
		const getTierById = vi.fn().mockResolvedValue(tier);
		const logger = buildLogger();
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			emailGateway,
			getTierById,
			whatsappRedirectUrl: "https://example.com/whatsapp",
			logger,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result.success).toBe(true);
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.process_checkout.notification_dispatch_failed",
				error: "Email service down",
				details: expect.objectContaining({
					channel: "welcome_email",
				}),
			}),
		);
	});

	it("logs stringified error when email fails with a non-Error value", async () => {
		const inviteTokenRaw = `token_${"y".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const invite = buildInvite(inviteTokenRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const emailGateway: EmailGateway = {
			sendEmail: vi.fn().mockRejectedValue("string error"),
		};
		const tier: MembershipTier = {
			id: asMembershipTierId("tier_basic"),
			name: "Basic Tier",
			displayPrice: "$100/year",
			billingPeriod: "annual",
			trialDays: 7,
			benefits: ["Benefit 1"],
			stripePriceId: "price_basic",
		};
		const getTierById = vi.fn().mockResolvedValue(tier);
		const logger = buildLogger();
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			emailGateway,
			getTierById,
			whatsappRedirectUrl: "https://example.com/whatsapp",
			logger,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result.success).toBe(true);
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.process_checkout.notification_dispatch_failed",
				error: "string error",
				details: expect.objectContaining({
					channel: "welcome_email",
				}),
			}),
		);
	});

	it("includes provider metadata when whatsapp notification fails", async () => {
		const inviteTokenRaw = `token_${"z".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const invite = buildInvite(inviteTokenRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const sendError = Object.assign(new Error("Rate limited"), {
			attempts: 3,
		});
		const whatsappMessenger = {
			sendMessage: vi.fn().mockRejectedValue(sendError),
			getErrorMetadata: vi.fn().mockReturnValue({
				status: 429,
				code: 20_429,
				moreInfo: "https://twilio.com/docs/errors/20429",
			}),
		};
		const logger = buildLogger();
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			whatsappMessenger,
			logger,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result.success).toBe(true);
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.process_checkout.notification_dispatch_failed",
				error: "Rate limited",
				details: expect.objectContaining({
					channel: "whatsapp_confirmation",
					attempts: 3,
					providerMetadata: {
						status: 429,
						code: 20_429,
						moreInfo: "https://twilio.com/docs/errors/20429",
					},
				}),
			}),
		);
	});

	it("does not send welcome email when tier is missing", async () => {
		const inviteTokenRaw = `token_${"w".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const invite = buildInvite(inviteTokenRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const emailGateway = buildEmailGateway();
		const getTierById = vi.fn().mockResolvedValue(null);
		const logger = buildLogger();
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			emailGateway,
			getTierById,
			logger,
			whatsappRedirectUrl: "https://example.com/whatsapp",
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result.success).toBe(true);
		expect(emailGateway.sendEmail).not.toHaveBeenCalled();
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.process_checkout.welcome_email_skipped",
				details: expect.objectContaining({
					reason: "tier_not_found",
					tierId: asMembershipTierId(tierIdRaw),
				}),
			}),
		);
	});

	it("logs rejected post-checkout notification promises", async () => {
		const inviteTokenRaw = `token_${"x".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const invite = buildInvite(inviteTokenRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const logger = buildLogger();
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			getTierById: vi.fn().mockRejectedValue(new Error("Tier lookup failed")),
			logger,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result.success).toBe(true);
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.process_checkout.notification_dispatch_failed",
				details: expect.objectContaining({
					channel: "welcome_email",
				}),
			}),
		);
	});

	it("handles null invoice hostedInvoiceUrl gracefully", async () => {
		const inviteTokenRaw = `token_${"q".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const invite = buildInvite(inviteTokenRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice: StripeInvoice = {
			id: "in_test_123",
			hostedInvoiceUrl: null,
			invoicePdf: null,
			status: "paid",
		};
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result.success).toBe(true);
		const [createParams] =
			vi.mocked(subscriptionRepository.create).mock.calls[0] ?? [];
		expect(createParams?.stripeInvoiceUrl).toBeUndefined();
	});

	it("rethrows generic errors from getSubscription without logging", async () => {
		const inviteTokenRaw = `token_${"r".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const genericError = new Error("Network failure");
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockRejectedValue(genericError),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(),
		};
		const logger = buildLogger();
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			logger,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);

		await expect(
			processCheckoutCompleted({ sessionId: session.id }),
		).rejects.toBe(genericError);
		expect(transactionRunner.run).not.toHaveBeenCalled();
		expect(logger.error).not.toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.process_checkout.stripe_subscription_data_error",
			}),
		);
	});

	it("uses default logger when none is provided in dependencies", async () => {
		const inviteTokenRaw = `token_${"A".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const invite = buildInvite(inviteTokenRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			logger: undefined,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result.success).toBe(true);
	});

	it("returns success false when session customerId is missing", async () => {
		const inviteTokenRaw = `token_${"B".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw, {
			customerId: null as unknown as typeof session.customerId,
		});
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(),
		};
		const logger = buildLogger();
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			logger,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result).toEqual({
			success: false,
			reason: "missing_subscription_data",
		});
		expect(transactionRunner.run).not.toHaveBeenCalled();
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.process_checkout.missing_subscription_data",
			}),
		);
	});

	it("syncs external post-payment status after successful checkout", async () => {
		const inviteTokenRaw = `token_${"c".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const invite = buildInvite(inviteTokenRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const notifyExternalPostPaymentStatus = vi
			.fn()
			.mockResolvedValue(undefined);
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			notifyExternalPostPaymentStatus,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result.success).toBe(true);
		expect(notifyExternalPostPaymentStatus).toHaveBeenCalledWith({
			userId: invite.userId,
		});
	});

	it("logs and continues when external post-payment sync fails", async () => {
		const inviteTokenRaw = `token_${"d".repeat(32)}`;
		const tierIdRaw = "tier_basic";
		const session = buildCheckoutSession(inviteTokenRaw, tierIdRaw);
		const invite = buildInvite(inviteTokenRaw);
		const stripeSubscription = buildStripeSubscription();
		const invoice = buildInvoice();
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository();
		const userRepository = buildUserRepository();
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});
		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};
		const notifyExternalPostPaymentStatus = vi
			.fn()
			.mockRejectedValue(new Error("attio unavailable"));
		const logger = buildLogger();
		const dependencies = buildDependencies({
			stripeGateway,
			transactionRunner,
			notifyExternalPostPaymentStatus,
			logger,
		});

		const processCheckoutCompleted =
			createProcessCheckoutCompleted(dependencies);
		const result = await processCheckoutCompleted({ sessionId: session.id });

		expect(result.success).toBe(true);
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.process_checkout.external_status_update_failed",
				details: { userId: invite.userId },
			}),
		);
	});
});
