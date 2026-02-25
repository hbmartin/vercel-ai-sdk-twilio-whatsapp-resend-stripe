import { describe, expect, it, vi } from "vitest";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { asUserId } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import { getRequestContext } from "@/modules/kernel/observability/context";
import {
	ActiveSubscriptionExistsError,
	asInviteId,
	asInviteToken,
	asMembershipSubscriptionId,
	asMembershipTierId,
	asStripeCheckoutSessionId,
	asStripeCustomerId,
	asStripePriceId,
	asStripeSubscriptionId,
	InvalidTierError,
	InviteAlreadyUsedError,
	InviteCheckoutSessionExistsError,
	InviteExpiredError,
	InviteNotFoundError,
	InviteRevokedError,
	InviteStripeSessionUpdateError,
	type MembershipTierId,
	StripeCheckoutSessionUrlMissingError,
} from "@/modules/memberships";
import type { InviteRepository } from "@/modules/memberships/application/ports/invite-repository";
import type { StripeGateway } from "@/modules/memberships/application/ports/stripe-gateway";
import type { SubscriptionRepository } from "@/modules/memberships/application/ports/subscription-repository";
import {
	type CreateCheckoutSessionDependencies,
	createCreateCheckoutSession,
} from "@/modules/memberships/application/use-cases/create-checkout-session";
import type { MembershipInviteWithToken } from "@/modules/memberships/domain/invite";
import type { MembershipTier } from "@/modules/memberships/domain/tier";

const BASE_URL = "https://example.com";

const buildClock = (now: Date): Clock => ({
	now: vi.fn(() => now),
});

const buildLogger = (): Logger => ({
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
	debug: vi.fn(),
	child: vi.fn().mockReturnThis(),
});

const buildInvite = (
	inviteTokenRaw: string,
	overrides: Partial<MembershipInviteWithToken> = {},
): MembershipInviteWithToken => ({
	id: asInviteId("invite-1"),
	userId: asUserId("user-1"),
	token: asInviteToken(inviteTokenRaw),
	email: "member@example.com",
	name: "Member",
	phone: "+15551234567",
	status: "pre_payment",
	stripeCustomerId: null,
	stripeCheckoutSessionId: null,
	trialDaysOverride: null,
	expiresAt: new Date("2026-02-01T00:00:00Z"),
	completedAt: null,
	revokedAt: null,
	createdAt: new Date("2026-01-01T00:00:00Z"),
	createdBy: null,
	...overrides,
});

const buildInviteRepository = (
	invite: MembershipInviteWithToken,
	overrides: Partial<InviteRepository> = {},
): InviteRepository => ({
	create: vi.fn().mockResolvedValue(invite),
	getById: vi.fn().mockResolvedValue(invite),
	getByToken: vi.fn().mockResolvedValue(invite),
	getLatestByUserId: vi.fn().mockResolvedValue(invite),
	getByEmail: vi.fn().mockResolvedValue(invite),
	list: vi.fn().mockResolvedValue({ invites: [invite], total: 1 }),
	revoke: vi.fn().mockResolvedValue(invite),
	markCompleted: vi.fn().mockResolvedValue(invite),
	updateStripeSession: vi.fn().mockResolvedValue({
		outcome: "updated",
		stripeCustomerId: invite.stripeCustomerId,
	}),
	markExpired: vi.fn().mockResolvedValue(invite),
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

const buildSubscriptionRepository = (
	overrides: Partial<SubscriptionRepository> = {},
): SubscriptionRepository => ({
	create: vi.fn(),
	getById: vi.fn(),
	getByStripeSubscriptionId: vi.fn(),
	getByUserId: vi.fn().mockResolvedValue(null),
	getActiveByEmail: vi.fn(),
	update: vi.fn(),
	list: vi.fn(),
	...overrides,
});

const buildTier = (
	tierId: MembershipTierId,
	overrides: Partial<MembershipTier> = {},
): MembershipTier => ({
	id: tierId,
	name: "Standard",
	displayPrice: "$10",
	billingPeriod: "monthly",
	trialDays: 7,
	benefits: ["Priority access"],
	stripePriceId: asStripePriceId("price_test_123"),
	...overrides,
});

function createCheckoutSessionUseCase(
	params: Omit<CreateCheckoutSessionDependencies, "subscriptionRepository"> & {
		subscriptionRepository?: SubscriptionRepository | undefined;
	},
) {
	return createCreateCheckoutSession({
		...params,
		subscriptionRepository:
			params.subscriptionRepository ?? buildSubscriptionRepository(),
	});
}

describe("create checkout session", () => {
	it("reuses an open checkout session when tier matches", async () => {
		const inviteTokenRaw = `token_${"c".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const existingSessionId = asStripeCheckoutSessionId("cs_existing_123");
		const invite = buildInvite(inviteTokenRaw, {
			stripeCheckoutSessionId: existingSessionId,
		});
		const tierId = asMembershipTierId("standard");
		const stripeGateway = buildStripeGateway({
			createCheckoutSession: vi.fn(),
			getCheckoutSession: vi.fn().mockResolvedValue({
				id: existingSessionId,
				url: "https://stripe.test/existing-open-checkout",
				customerId: null,
				customerEmail: invite.email,
				customerPhone: invite.phone,
				subscriptionId: null,
				status: "open",
				metadata: {
					inviteToken,
					tierId,
				},
			}),
		});
		const inviteRepository = buildInviteRepository(invite);
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(buildTier(tierId));
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		const result = await createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		expect(result).toEqual({
			sessionId: existingSessionId,
			checkoutUrl: "https://stripe.test/existing-open-checkout",
		});
		expect(stripeGateway.getCheckoutSession).toHaveBeenCalledWith(
			existingSessionId,
		);
		expect(stripeGateway.createCheckoutSession).not.toHaveBeenCalled();
		expect(stripeGateway.expireCheckoutSession).not.toHaveBeenCalled();
	});

	it("throws when an open checkout session is missing its URL", async () => {
		const inviteTokenRaw = `token_${"m".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const existingSessionId = asStripeCheckoutSessionId(
			"cs_existing_missing_url",
		);
		const tierId = asMembershipTierId("standard");
		const invite = buildInvite(inviteTokenRaw, {
			stripeCheckoutSessionId: existingSessionId,
		});
		const stripeGateway = buildStripeGateway({
			createCheckoutSession: vi.fn(),
			getCheckoutSession: vi.fn().mockResolvedValue({
				id: existingSessionId,
				url: null,
				customerId: null,
				customerEmail: invite.email,
				customerPhone: invite.phone,
				subscriptionId: null,
				status: "open",
				metadata: {
					inviteToken,
					tierId,
				},
			}),
		});
		const inviteRepository = buildInviteRepository(invite);
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(buildTier(tierId));
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		await expect(
			createCheckoutSession({
				token: inviteToken,
				tierId,
			}),
		).rejects.toBeInstanceOf(StripeCheckoutSessionUrlMissingError);
		expect(stripeGateway.createCheckoutSession).not.toHaveBeenCalled();
	});

	it("throws when an existing checkout session is already complete", async () => {
		const inviteTokenRaw = `token_${"n".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const existingSessionId = asStripeCheckoutSessionId("cs_existing_complete");
		const tierId = asMembershipTierId("standard");
		const invite = buildInvite(inviteTokenRaw, {
			stripeCheckoutSessionId: existingSessionId,
		});
		const stripeGateway = buildStripeGateway({
			createCheckoutSession: vi.fn(),
			getCheckoutSession: vi.fn().mockResolvedValue({
				id: existingSessionId,
				url: null,
				customerId: asStripeCustomerId("cus_complete_123"),
				customerEmail: invite.email,
				customerPhone: invite.phone,
				subscriptionId: null,
				status: "complete",
				metadata: {
					inviteToken,
					tierId,
				},
			}),
		});
		const inviteRepository = buildInviteRepository(invite);
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(buildTier(tierId));
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		const request = createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		await expect(request).rejects.toBeInstanceOf(
			InviteCheckoutSessionExistsError,
		);
		await expect(request).rejects.toMatchObject({
			code: "conflict:invite_checkout_session_exists",
			details: {
				inviteId: invite.id,
				stripeCheckoutSessionId: existingSessionId,
			},
		});
		expect(stripeGateway.createCheckoutSession).not.toHaveBeenCalled();
	});

	it("throws ActiveSubscriptionExistsError when invite email already has an active subscription", async () => {
		const inviteTokenRaw = `token_${"s".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const invite = buildInvite(inviteTokenRaw);
		const tierId = asMembershipTierId("standard");
		const stripeGateway = buildStripeGateway({
			createCheckoutSession: vi.fn(),
		});
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository({
			getActiveByEmail: vi.fn().mockResolvedValue({
				id: asMembershipSubscriptionId("sub_active_123"),
				userId: asUserId("user-2"),
				inviteId: null,
				stripeSubscriptionId: asStripeSubscriptionId("sub_active_stripe_123"),
				stripeCustomerId: asStripeCustomerId("cus_active_123"),
				stripeInvoiceId: null,
				stripeInvoiceUrl: null,
				status: "active",
				tierId,
				currentPeriodStart: null,
				currentPeriodEnd: null,
				trialEnd: null,
				canceledAt: null,
				createdAt: new Date("2026-01-01T00:00:00Z"),
				updatedAt: new Date("2026-01-01T00:00:00Z"),
			}),
		});
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(buildTier(tierId));
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			subscriptionRepository,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		await expect(
			createCheckoutSession({
				token: inviteToken,
				tierId,
			}),
		).rejects.toBeInstanceOf(ActiveSubscriptionExistsError);
		expect(stripeGateway.createCheckoutSession).not.toHaveBeenCalled();
	});

	it("rotates and expires open session when tier mismatches", async () => {
		const inviteTokenRaw = `token_${"u".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const existingSessionId = asStripeCheckoutSessionId(
			"cs_existing_tier_mismatch",
		);
		const newSessionId = asStripeCheckoutSessionId(
			"cs_regenerated_tier_mismatch",
		);
		const tierId = asMembershipTierId("standard");
		const invite = buildInvite(inviteTokenRaw, {
			stripeCheckoutSessionId: existingSessionId,
		});
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue({
				id: existingSessionId,
				url: "https://stripe.test/existing-open-checkout",
				customerId: null,
				customerEmail: invite.email,
				customerPhone: invite.phone,
				subscriptionId: null,
				status: "open",
				metadata: {
					inviteToken,
					tierId: asMembershipTierId("legacy"),
				},
			}),
			expireCheckoutSession: vi.fn().mockResolvedValue("expired"),
			createCheckoutSession: vi.fn().mockResolvedValue({
				id: newSessionId,
				url: "https://stripe.test/checkout-regenerated",
				customerId: null,
			}),
		});
		const inviteRepository = buildInviteRepository(invite);
		const tier = buildTier(tierId);
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(tier);
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		const result = await createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		expect(result).toEqual({
			sessionId: newSessionId,
			checkoutUrl: "https://stripe.test/checkout-regenerated",
		});
		expect(stripeGateway.expireCheckoutSession).toHaveBeenCalledWith(
			existingSessionId,
		);
		expect(stripeGateway.createCheckoutSession).toHaveBeenCalledWith(
			expect.objectContaining({
				idempotencyKey: `checkout:${invite.id}:tier:${tierId}:retry:${existingSessionId}`,
			}),
		);
		expect(inviteRepository.updateStripeSession).toHaveBeenCalledWith({
			inviteId: invite.id,
			stripeCheckoutSessionId: newSessionId,
			stripeCustomerId: undefined,
			expectedPreviousSessionId: existingSessionId,
		});
	});

	it("rotates and expires open session when invite token mismatches", async () => {
		const inviteTokenRaw = `token_${"v".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const otherInviteToken = asInviteToken(`token_${"w".repeat(32)}`);
		const existingSessionId = asStripeCheckoutSessionId(
			"cs_existing_invite_mismatch",
		);
		const newSessionId = asStripeCheckoutSessionId(
			"cs_regenerated_invite_mismatch",
		);
		const tierId = asMembershipTierId("standard");
		const invite = buildInvite(inviteTokenRaw, {
			stripeCheckoutSessionId: existingSessionId,
		});
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue({
				id: existingSessionId,
				url: "https://stripe.test/existing-open-checkout",
				customerId: null,
				customerEmail: invite.email,
				customerPhone: invite.phone,
				subscriptionId: null,
				status: "open",
				metadata: {
					inviteToken: otherInviteToken,
					tierId,
				},
			}),
			expireCheckoutSession: vi.fn().mockResolvedValue("expired"),
			createCheckoutSession: vi.fn().mockResolvedValue({
				id: newSessionId,
				url: "https://stripe.test/checkout-regenerated",
				customerId: null,
			}),
		});
		const inviteRepository = buildInviteRepository(invite);
		const tier = buildTier(tierId);
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(tier);
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		const result = await createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		expect(result).toEqual({
			sessionId: newSessionId,
			checkoutUrl: "https://stripe.test/checkout-regenerated",
		});
		expect(stripeGateway.expireCheckoutSession).toHaveBeenCalledWith(
			existingSessionId,
		);
		expect(inviteRepository.updateStripeSession).toHaveBeenCalledWith({
			inviteId: invite.id,
			stripeCheckoutSessionId: newSessionId,
			stripeCustomerId: undefined,
			expectedPreviousSessionId: existingSessionId,
		});
	});

	it("rotates and expires open session when customer mismatches", async () => {
		const inviteTokenRaw = `token_${"x".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const existingSessionId = asStripeCheckoutSessionId(
			"cs_existing_customer_mismatch",
		);
		const newSessionId = asStripeCheckoutSessionId(
			"cs_regenerated_customer_mismatch",
		);
		const expectedCustomerId = asStripeCustomerId("cus_expected_123");
		const mismatchedCustomerId = asStripeCustomerId("cus_other_456");
		const tierId = asMembershipTierId("standard");
		const invite = buildInvite(inviteTokenRaw, {
			stripeCheckoutSessionId: existingSessionId,
			stripeCustomerId: expectedCustomerId,
		});
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue({
				id: existingSessionId,
				url: "https://stripe.test/existing-open-checkout",
				customerId: mismatchedCustomerId,
				customerEmail: invite.email,
				customerPhone: invite.phone,
				subscriptionId: null,
				status: "open",
				metadata: {
					inviteToken,
					tierId,
				},
			}),
			expireCheckoutSession: vi.fn().mockResolvedValue("expired"),
			createCheckoutSession: vi.fn().mockResolvedValue({
				id: newSessionId,
				url: "https://stripe.test/checkout-regenerated",
				customerId: expectedCustomerId,
			}),
		});
		const inviteRepository = buildInviteRepository(invite);
		const tier = buildTier(tierId);
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(tier);
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		const result = await createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		expect(result).toEqual({
			sessionId: newSessionId,
			checkoutUrl: "https://stripe.test/checkout-regenerated",
		});
		expect(stripeGateway.expireCheckoutSession).toHaveBeenCalledWith(
			existingSessionId,
		);
		expect(stripeGateway.createCheckoutSession).toHaveBeenCalledWith(
			expect.objectContaining({
				existingCustomerId: expectedCustomerId,
			}),
		);
		expect(inviteRepository.updateStripeSession).toHaveBeenCalledWith({
			inviteId: invite.id,
			stripeCheckoutSessionId: newSessionId,
			stripeCustomerId: expectedCustomerId,
			expectedPreviousSessionId: existingSessionId,
		});
	});

	it("reuses stripe customer from subscription when invite has no customer ID", async () => {
		const inviteTokenRaw = `token_${"s".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const invite = buildInvite(inviteTokenRaw, {
			stripeCustomerId: null,
		});
		const customerId = asStripeCustomerId("cus_subscription_123");
		const sessionId = asStripeCheckoutSessionId("cs_from_subscription_123");
		const tierId = asMembershipTierId("standard");
		const stripeGateway = buildStripeGateway({
			createCheckoutSession: vi.fn().mockResolvedValue({
				id: sessionId,
				url: "https://stripe.test/checkout-subscription-customer",
				customerId,
			}),
		});
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository({
			getByUserId: vi.fn().mockResolvedValue({
				id: asMembershipSubscriptionId("sub-internal-1"),
				userId: invite.userId,
				inviteId: invite.id,
				stripeSubscriptionId: asStripeSubscriptionId("sub_stripe_123"),
				stripeCustomerId: customerId,
				stripeInvoiceId: null,
				stripeInvoiceUrl: null,
				status: "active",
				tierId,
				currentPeriodStart: null,
				currentPeriodEnd: null,
				trialEnd: null,
				canceledAt: null,
				createdAt: new Date("2026-01-01T00:00:00Z"),
				updatedAt: new Date("2026-01-01T00:00:00Z"),
			}),
		});
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(buildTier(tierId));
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			subscriptionRepository,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		const result = await createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		expect(result).toEqual({
			sessionId,
			checkoutUrl: "https://stripe.test/checkout-subscription-customer",
		});
		expect(subscriptionRepository.getByUserId).toHaveBeenCalledWith(
			invite.userId,
		);
		expect(stripeGateway.createCheckoutSession).toHaveBeenCalledWith(
			expect.objectContaining({
				existingCustomerId: customerId,
				inviteId: invite.id,
			}),
		);
	});

	it("passes undefined existingCustomerId when no existing subscription is found", async () => {
		const inviteTokenRaw = `token_${"w".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const invite = buildInvite(inviteTokenRaw, {
			stripeCustomerId: null,
		});
		const sessionId = asStripeCheckoutSessionId("cs_no_sub_repo_123");
		const tierId = asMembershipTierId("standard");
		const stripeGateway = buildStripeGateway({
			createCheckoutSession: vi.fn().mockResolvedValue({
				id: sessionId,
				url: "https://stripe.test/checkout-no-sub-repo",
				customerId: null,
			}),
		});
		const inviteRepository = buildInviteRepository(invite);
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(buildTier(tierId));
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		const result = await createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		expect(result.sessionId).toBe(sessionId);
		expect(stripeGateway.createCheckoutSession).toHaveBeenCalledWith(
			expect.objectContaining({
				existingCustomerId: undefined,
			}),
		);
	});

	it("passes undefined existingCustomerId when subscription repository returns null", async () => {
		const inviteTokenRaw = `token_${"x".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const invite = buildInvite(inviteTokenRaw, {
			stripeCustomerId: null,
		});
		const sessionId = asStripeCheckoutSessionId("cs_sub_null_123");
		const tierId = asMembershipTierId("standard");
		const stripeGateway = buildStripeGateway({
			createCheckoutSession: vi.fn().mockResolvedValue({
				id: sessionId,
				url: "https://stripe.test/checkout-sub-null",
				customerId: null,
			}),
		});
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository({
			getByUserId: vi.fn().mockResolvedValue(null),
		});
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(buildTier(tierId));
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			subscriptionRepository,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		const result = await createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		expect(result.sessionId).toBe(sessionId);
		expect(subscriptionRepository.getByUserId).toHaveBeenCalledWith(
			invite.userId,
		);
		expect(stripeGateway.createCheckoutSession).toHaveBeenCalledWith(
			expect.objectContaining({
				existingCustomerId: undefined,
			}),
		);
	});

	it("reuses stripe customer from subscription with different inviteId", async () => {
		const inviteTokenRaw = `token_${"y".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const invite = buildInvite(inviteTokenRaw, {
			stripeCustomerId: null,
		});
		const customerId = asStripeCustomerId("cus_other_invite_456");
		const sessionId = asStripeCheckoutSessionId("cs_other_invite_123");
		const tierId = asMembershipTierId("standard");
		const stripeGateway = buildStripeGateway({
			createCheckoutSession: vi.fn().mockResolvedValue({
				id: sessionId,
				url: "https://stripe.test/checkout-other-invite",
				customerId,
			}),
		});
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository({
			getByUserId: vi.fn().mockResolvedValue({
				id: asMembershipSubscriptionId("sub-from-other-invite"),
				userId: invite.userId,
				inviteId: asInviteId("invite-different"),
				stripeSubscriptionId: asStripeSubscriptionId("sub_other_stripe"),
				stripeCustomerId: customerId,
				stripeInvoiceId: null,
				stripeInvoiceUrl: null,
				status: "active",
				tierId,
				currentPeriodStart: null,
				currentPeriodEnd: null,
				trialEnd: null,
				canceledAt: null,
				createdAt: new Date("2025-06-01T00:00:00Z"),
				updatedAt: new Date("2025-06-01T00:00:00Z"),
			}),
		});
		const logger = buildLogger();
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(buildTier(tierId));
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			subscriptionRepository,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
			logger,
		});

		const result = await createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		expect(result.sessionId).toBe(sessionId);
		expect(subscriptionRepository.getByUserId).toHaveBeenCalledWith(
			invite.userId,
		);
		expect(stripeGateway.createCheckoutSession).toHaveBeenCalledWith(
			expect.objectContaining({
				existingCustomerId: customerId,
			}),
		);
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event:
					"memberships.create_checkout_session.reusing_subscription_customer_id",
				details: expect.objectContaining({
					inviteId: invite.id,
					userId: invite.userId,
					stripeCustomerId: customerId,
				}),
			}),
		);
	});

	it("prefers invite stripeCustomerId over subscription repository lookup", async () => {
		const inviteTokenRaw = `token_${"z".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const inviteCustomerId = asStripeCustomerId("cus_from_invite");
		const invite = buildInvite(inviteTokenRaw, {
			stripeCustomerId: inviteCustomerId,
		});
		const sessionId = asStripeCheckoutSessionId("cs_invite_priority_123");
		const tierId = asMembershipTierId("standard");
		const stripeGateway = buildStripeGateway({
			createCheckoutSession: vi.fn().mockResolvedValue({
				id: sessionId,
				url: "https://stripe.test/checkout-invite-priority",
				customerId: inviteCustomerId,
			}),
		});
		const inviteRepository = buildInviteRepository(invite);
		const subscriptionRepository = buildSubscriptionRepository({
			getByUserId: vi.fn(),
		});
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(buildTier(tierId));
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			subscriptionRepository,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		const result = await createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		expect(result.sessionId).toBe(sessionId);
		expect(subscriptionRepository.getByUserId).not.toHaveBeenCalled();
		expect(stripeGateway.createCheckoutSession).toHaveBeenCalledWith(
			expect.objectContaining({
				existingCustomerId: inviteCustomerId,
			}),
		);
	});

	it("regenerates checkout session when existing session is expired", async () => {
		const inviteTokenRaw = `token_${"o".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const existingSessionId = asStripeCheckoutSessionId("cs_existing_expired");
		const newSessionId = asStripeCheckoutSessionId("cs_regenerated_123");
		const tierId = asMembershipTierId("standard");
		const invite = buildInvite(inviteTokenRaw, {
			stripeCheckoutSessionId: existingSessionId,
		});
		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue({
				id: existingSessionId,
				url: null,
				customerId: null,
				customerEmail: invite.email,
				customerPhone: invite.phone,
				subscriptionId: null,
				status: "expired",
				metadata: {
					inviteToken,
					tierId,
				},
			}),
			createCheckoutSession: vi.fn().mockResolvedValue({
				id: newSessionId,
				url: "https://stripe.test/checkout-regenerated",
				customerId: null,
			}),
		});
		const inviteRepository = buildInviteRepository(invite);
		const tier = buildTier(tierId);
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(tier);
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		const result = await createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		expect(result).toEqual({
			sessionId: newSessionId,
			checkoutUrl: "https://stripe.test/checkout-regenerated",
		});
		expect(stripeGateway.createCheckoutSession).toHaveBeenCalledWith(
			expect.objectContaining({
				idempotencyKey: `checkout:${invite.id}:tier:${tierId}:retry:${existingSessionId}`,
			}),
		);
		expect(inviteRepository.updateStripeSession).toHaveBeenCalledWith({
			inviteId: invite.id,
			stripeCheckoutSessionId: newSessionId,
			stripeCustomerId: undefined,
			expectedPreviousSessionId: existingSessionId,
		});
	});

	it("throws when created checkout session URL is blank", async () => {
		const inviteTokenRaw = `token_${"q".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const invite = buildInvite(inviteTokenRaw);
		const sessionId = asStripeCheckoutSessionId("cs_created_blank_url");
		const tierId = asMembershipTierId("standard");
		const stripeGateway = buildStripeGateway({
			createCheckoutSession: vi.fn().mockResolvedValue({
				id: sessionId,
				url: "",
				customerId: null,
			}),
		});
		const inviteRepository = buildInviteRepository(invite);
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(buildTier(tierId));
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		await expect(
			createCheckoutSession({
				token: inviteToken,
				tierId,
			}),
		).rejects.toBeInstanceOf(StripeCheckoutSessionUrlMissingError);
	});

	it("throws when a concurrent request already reserved a checkout session", async () => {
		const inviteTokenRaw = `token_${"a".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const invite = buildInvite(inviteTokenRaw);
		const sessionId = asStripeCheckoutSessionId("cs_test_123");
		const existingSessionId = asStripeCheckoutSessionId("cs_existing_456");
		const customerId = asStripeCustomerId("cus_test_123");
		const stripeGateway = buildStripeGateway({
			createCheckoutSession: vi.fn().mockResolvedValue({
				id: sessionId,
				url: "https://stripe.test/checkout",
				customerId,
			}),
		});
		const inviteRepository = buildInviteRepository(invite, {
			updateStripeSession: vi.fn().mockResolvedValue({
				outcome: "not_updated",
				reason: "checkout_session_already_set",
				existingStripeCheckoutSessionId: existingSessionId,
			}),
		});
		const tierId = asMembershipTierId("standard");
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(buildTier(tierId));
		const logger = buildLogger();
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
			logger,
		});

		const request = createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		await expect(request).rejects.toBeInstanceOf(
			InviteCheckoutSessionExistsError,
		);
		await expect(request).rejects.toMatchObject({
			code: "conflict:invite_checkout_session_exists",
			details: {
				inviteId: invite.id,
				stripeCheckoutSessionId: existingSessionId,
			},
		});

		expect(stripeGateway.createCheckoutSession).toHaveBeenCalledWith({
			customerEmail: invite.email,
			customerName: invite.name,
			customerPhone: invite.phone,
			stripePriceId: buildTier(tierId).stripePriceId,
			trialDays: buildTier(tierId).trialDays,
			successUrl: `${BASE_URL}/welcome?session_id={CHECKOUT_SESSION_ID}`,
			cancelUrl: `${BASE_URL}/invite/${inviteToken}`,
			inviteId: invite.id,
			metadata: {
				inviteToken,
				tierId,
			},
			existingCustomerId: undefined,
			idempotencyKey: `checkout:${invite.id}:tier:${tierId}`,
			expiresAtUnixSeconds: 1_768_521_600,
		});
		expect(inviteRepository.updateStripeSession).toHaveBeenCalledWith({
			inviteId: invite.id,
			stripeCheckoutSessionId: sessionId,
			stripeCustomerId: customerId,
		});
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event:
					"memberships.create_checkout_session.persisting_stripe_session_not_updated",
			}),
		);
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event:
					"memberships.create_checkout_session.persisting_stripe_session_conflict",
			}),
		);
	});

	it("throws when stripe session link fails without an existing reservation", async () => {
		const inviteTokenRaw = `token_${"d".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const invite = buildInvite(inviteTokenRaw);
		const sessionId = asStripeCheckoutSessionId("cs_test_999");
		const customerId = asStripeCustomerId("cus_test_999");
		const stripeGateway = buildStripeGateway({
			createCheckoutSession: vi.fn().mockResolvedValue({
				id: sessionId,
				url: "https://stripe.test/checkout",
				customerId,
			}),
		});
		const inviteRepository = buildInviteRepository(invite, {
			updateStripeSession: vi.fn().mockResolvedValue({
				outcome: "not_updated",
				reason: "invite_not_found",
				existingStripeCheckoutSessionId: null,
			}),
		});
		const tierId = asMembershipTierId("standard");
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(buildTier(tierId));
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		const request = createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		await expect(request).rejects.toBeInstanceOf(
			InviteStripeSessionUpdateError,
		);
		await expect(request).rejects.toMatchObject({
			code: "server_error:invite_stripe_session_update_failed",
			details: {
				inviteId: invite.id,
				stripeCheckoutSessionId: sessionId,
				stripeCustomerId: customerId,
			},
		});
	});

	it("returns the session data when stripe session link succeeds", async () => {
		const inviteTokenRaw = `token_${"b".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const invite = buildInvite(inviteTokenRaw);
		const sessionId = asStripeCheckoutSessionId("cs_test_456");
		const stripeGateway = buildStripeGateway({
			createCheckoutSession: vi.fn().mockResolvedValue({
				id: sessionId,
				url: "https://stripe.test/checkout-success",
				customerId: null,
			}),
		});
		const inviteRepository = buildInviteRepository(invite);
		const tierId = asMembershipTierId("standard");
		const tier = buildTier(tierId);
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(tier);
		const logger = buildLogger();
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
			logger,
		});

		const result = await createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		expect(result).toEqual({
			sessionId,
			checkoutUrl: "https://stripe.test/checkout-success",
		});
		expect(stripeGateway.createCheckoutSession).toHaveBeenCalledWith({
			customerEmail: invite.email,
			customerName: invite.name,
			customerPhone: invite.phone,
			stripePriceId: tier.stripePriceId,
			trialDays: tier.trialDays,
			successUrl: `${BASE_URL}/welcome?session_id={CHECKOUT_SESSION_ID}`,
			cancelUrl: `${BASE_URL}/invite/${inviteToken}`,
			inviteId: invite.id,
			metadata: {
				inviteToken,
				tierId,
			},
			existingCustomerId: undefined,
			idempotencyKey: `checkout:${invite.id}:tier:${tierId}`,
			expiresAtUnixSeconds: 1_768_521_600,
		});
		const infoEvents = (logger.info as ReturnType<typeof vi.fn>).mock.calls.map(
			(call) => call[0].event,
		);
		expect(infoEvents).toEqual(
			expect.arrayContaining([
				"memberships.create_checkout_session.started",
				"memberships.create_checkout_session.invite_validated",
				"memberships.create_checkout_session.tier_validated",
				"memberships.create_checkout_session.session_decision_started",
				"memberships.create_checkout_session.no_existing_session",
				"memberships.create_checkout_session.creating_stripe_session",
				"memberships.create_checkout_session.stripe_session_created",
				"memberships.create_checkout_session.persisting_stripe_session_started",
				"memberships.create_checkout_session.persisting_stripe_session_succeeded",
				"memberships.create_checkout_session.completed",
			]),
		);
	});

	it("uses invite trialDaysOverride when creating checkout session", async () => {
		const inviteTokenRaw = `token_${"o".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const invite = buildInvite(inviteTokenRaw, { trialDaysOverride: 14 });
		const sessionId = asStripeCheckoutSessionId("cs_trial_override_456");
		const stripeGateway = buildStripeGateway({
			createCheckoutSession: vi.fn().mockResolvedValue({
				id: sessionId,
				url: "https://stripe.test/checkout-trial-override",
				customerId: null,
			}),
		});
		const inviteRepository = buildInviteRepository(invite);
		const tierId = asMembershipTierId("standard");
		const tier = buildTier(tierId, { trialDays: 30 });
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(tier);
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		const result = await createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		expect(result).toEqual({
			sessionId,
			checkoutUrl: "https://stripe.test/checkout-trial-override",
		});
		expect(stripeGateway.createCheckoutSession).toHaveBeenCalledWith(
			expect.objectContaining({
				trialDays: 14,
			}),
		);
	});

	it("adds requestId to log entries when provided", async () => {
		const inviteTokenRaw = `token_${"r".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const invite = buildInvite(inviteTokenRaw);
		const sessionId = asStripeCheckoutSessionId("cs_test_request_id");
		const tierId = asMembershipTierId("standard");
		const logger = buildLogger();
		const stripeGateway = buildStripeGateway({
			createCheckoutSession: vi.fn().mockResolvedValue({
				id: sessionId,
				url: "https://stripe.test/checkout-with-request-id",
				customerId: null,
			}),
		});
		const inviteRepository = buildInviteRepository(invite);
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(buildTier(tierId));
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
			logger,
		});

		await createCheckoutSession({
			token: inviteToken,
			tierId,
			requestId: "req_checkout_123",
		});

		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.create_checkout_session.started",
				requestId: "req_checkout_123",
			}),
		);
		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.create_checkout_session.completed",
				requestId: "req_checkout_123",
			}),
		);
	});

	it("binds request context with requestId and startTime", async () => {
		const inviteTokenRaw = `token_${"q".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const invite = buildInvite(inviteTokenRaw);
		const sessionId = asStripeCheckoutSessionId("cs_context_test_123");
		const tierId = asMembershipTierId("standard");
		const clockNow = new Date("2026-01-15T00:00:00Z");
		let observedRequestContext = getRequestContext();
		const stripeGateway = buildStripeGateway({
			createCheckoutSession: vi.fn().mockImplementation(async () => {
				observedRequestContext = getRequestContext();
				return {
					id: sessionId,
					url: "https://stripe.test/context-checkout",
					customerId: null,
				};
			}),
		});
		const inviteRepository = buildInviteRepository(invite);
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(buildTier(tierId));
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(clockNow),
			getTierById,
			baseUrl: BASE_URL,
		});

		await createCheckoutSession({
			token: inviteToken,
			tierId,
			requestId: "req_context_123",
		});

		expect(observedRequestContext).toEqual(
			expect.objectContaining({
				requestId: "req_context_123",
				service: "memberships.create_checkout_session",
				startTime: clockNow.getTime(),
			}),
		);
	});

	it("keeps request context available when downstream dependencies throw", async () => {
		const inviteTokenRaw = `token_${"u".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const invite = buildInvite(inviteTokenRaw);
		const tierId = asMembershipTierId("standard");
		const clockNow = new Date("2026-01-15T00:00:00Z");
		let observedRequestContext = getRequestContext();
		const stripeGateway = buildStripeGateway({
			createCheckoutSession: vi.fn().mockImplementation(async () => {
				observedRequestContext = getRequestContext();
				throw new Error("stripe unavailable");
			}),
		});
		const inviteRepository = buildInviteRepository(invite);
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(buildTier(tierId));
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(clockNow),
			getTierById,
			baseUrl: BASE_URL,
		});

		await expect(
			createCheckoutSession({
				token: inviteToken,
				tierId,
				requestId: "req_context_error_123",
			}),
		).rejects.toThrow("stripe unavailable");

		expect(observedRequestContext).toEqual(
			expect.objectContaining({
				requestId: "req_context_error_123",
				service: "memberships.create_checkout_session",
				startTime: clockNow.getTime(),
			}),
		);
	});

	it("does not create request context when requestId is missing", async () => {
		const inviteTokenRaw = `token_${"v".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const invite = buildInvite(inviteTokenRaw);
		const sessionId = asStripeCheckoutSessionId("cs_no_context_123");
		const tierId = asMembershipTierId("standard");
		let observedRequestContext = getRequestContext();
		const stripeGateway = buildStripeGateway({
			createCheckoutSession: vi.fn().mockImplementation(async () => {
				observedRequestContext = getRequestContext();
				return {
					id: sessionId,
					url: "https://stripe.test/no-context-checkout",
					customerId: null,
				};
			}),
		});
		const inviteRepository = buildInviteRepository(invite);
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(buildTier(tierId));
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		await createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		expect(observedRequestContext).toBeUndefined();
	});

	it("uses the same idempotency key for retries with the same invite and tier", async () => {
		const inviteTokenRaw = `token_${"e".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const invite = buildInvite(inviteTokenRaw);
		const sessionId = asStripeCheckoutSessionId("cs_test_789");
		const stripeGateway = buildStripeGateway({
			createCheckoutSession: vi.fn().mockResolvedValue({
				id: sessionId,
				url: "https://stripe.test/checkout",
				customerId: null,
			}),
		});
		const inviteRepository = buildInviteRepository(invite);
		const tierId = asMembershipTierId("standard");
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(buildTier(tierId));
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		await createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		const firstCallKey = (
			stripeGateway.createCheckoutSession as ReturnType<typeof vi.fn>
		).mock.calls[0][0].idempotencyKey;

		inviteRepository.getByToken = vi.fn().mockResolvedValue(invite);

		await createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		const secondCallKey = (
			stripeGateway.createCheckoutSession as ReturnType<typeof vi.fn>
		).mock.calls[1][0].idempotencyKey;

		expect(firstCallKey).toBe(secondCallKey);
		expect(firstCallKey).toBe(`checkout:${invite.id}:tier:${tierId}`);
	});

	it("throws InviteNotFoundError when invite does not exist", async () => {
		const inviteTokenRaw = `token_${"f".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const stripeGateway = buildStripeGateway();
		const inviteRepository = buildInviteRepository(
			buildInvite(inviteTokenRaw),
			{
				getByToken: vi.fn().mockResolvedValue(null),
			},
		);
		const tierId = asMembershipTierId("standard");
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(buildTier(tierId));
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		const request = createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		await expect(request).rejects.toBeInstanceOf(InviteNotFoundError);
		await expect(request).rejects.toMatchObject({
			code: "not_found:membership_invite",
		});
		expect(stripeGateway.createCheckoutSession).not.toHaveBeenCalled();
	});

	it("throws InviteExpiredError when invite is expired", async () => {
		const inviteTokenRaw = `token_${"g".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const invite = buildInvite(inviteTokenRaw, {
			expiresAt: new Date("2026-01-01T00:00:00Z"),
		});
		const stripeGateway = buildStripeGateway();
		const inviteRepository = buildInviteRepository(invite);
		const tierId = asMembershipTierId("standard");
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(buildTier(tierId));
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		const request = createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		await expect(request).rejects.toBeInstanceOf(InviteExpiredError);
		await expect(request).rejects.toMatchObject({
			code: "bad_request:invite_expired",
		});
		expect(stripeGateway.createCheckoutSession).not.toHaveBeenCalled();
	});

	it("throws InviteRevokedError when invite is revoked", async () => {
		const inviteTokenRaw = `token_${"h".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const invite = buildInvite(inviteTokenRaw, {
			status: "revoked",
			revokedAt: new Date("2026-01-10T00:00:00Z"),
		});
		const stripeGateway = buildStripeGateway();
		const inviteRepository = buildInviteRepository(invite);
		const tierId = asMembershipTierId("standard");
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(buildTier(tierId));
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		const request = createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		await expect(request).rejects.toBeInstanceOf(InviteRevokedError);
		await expect(request).rejects.toMatchObject({
			code: "bad_request:invite_revoked",
		});
		expect(stripeGateway.createCheckoutSession).not.toHaveBeenCalled();
	});

	it("throws InviteAlreadyUsedError when invite is completed", async () => {
		const inviteTokenRaw = `token_${"i".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const invite = buildInvite(inviteTokenRaw, {
			status: "active",
			completedAt: new Date("2026-01-10T00:00:00Z"),
		});
		const stripeGateway = buildStripeGateway();
		const inviteRepository = buildInviteRepository(invite);
		const tierId = asMembershipTierId("standard");
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(buildTier(tierId));
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		const request = createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		await expect(request).rejects.toBeInstanceOf(InviteAlreadyUsedError);
		await expect(request).rejects.toMatchObject({
			code: "bad_request:invite_already_used",
		});
		expect(stripeGateway.createCheckoutSession).not.toHaveBeenCalled();
	});

	it("throws InvalidTierError when tier does not exist", async () => {
		const inviteTokenRaw = `token_${"j".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const invite = buildInvite(inviteTokenRaw);
		const stripeGateway = buildStripeGateway();
		const inviteRepository = buildInviteRepository(invite);
		const tierId = asMembershipTierId("nonexistent");
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(null);
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		const request = createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		await expect(request).rejects.toBeInstanceOf(InvalidTierError);
		await expect(request).rejects.toMatchObject({
			code: "bad_request:invalid_tier",
			details: { tierId },
		});
		expect(stripeGateway.createCheckoutSession).not.toHaveBeenCalled();
	});

	it("uses existing customer ID when invite has one", async () => {
		const inviteTokenRaw = `token_${"l".repeat(32)}`;
		const inviteToken = asInviteToken(inviteTokenRaw);
		const existingCustomerId = asStripeCustomerId("cus_existing_789");
		const invite = buildInvite(inviteTokenRaw, {
			stripeCustomerId: existingCustomerId,
		});
		const sessionId = asStripeCheckoutSessionId("cs_test_existing");
		const stripeGateway = buildStripeGateway({
			createCheckoutSession: vi.fn().mockResolvedValue({
				id: sessionId,
				url: "https://stripe.test/checkout-existing",
				customerId: existingCustomerId,
			}),
		});
		const inviteRepository = buildInviteRepository(invite);
		const tierId = asMembershipTierId("standard");
		const tier = buildTier(tierId);
		const getTierById = vi
			.fn<(id: MembershipTierId) => Promise<MembershipTier | null>>()
			.mockResolvedValue(tier);
		const createCheckoutSession = createCheckoutSessionUseCase({
			inviteRepository,
			stripeGateway,
			clock: buildClock(new Date("2026-01-15T00:00:00Z")),
			getTierById,
			baseUrl: BASE_URL,
		});

		const result = await createCheckoutSession({
			token: inviteToken,
			tierId,
		});

		expect(result.sessionId).toBe(sessionId);
		expect(stripeGateway.createCheckoutSession).toHaveBeenCalledWith(
			expect.objectContaining({
				existingCustomerId,
			}),
		);
	});
});
