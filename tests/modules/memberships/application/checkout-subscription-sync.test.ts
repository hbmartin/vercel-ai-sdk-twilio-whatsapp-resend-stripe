import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { normalizedEmailSchema } from "@/modules/kernel";
import { asUserId, type UserId } from "@/modules/kernel/domain/ids";
import {
	membershipInvite,
	user,
} from "@/modules/kernel/infrastructure/db/schema";
import type { Logger } from "@/modules/kernel/observability";
import type { InviteRepository } from "@/modules/memberships/application/ports/invite-repository";
import type { MembershipTransactionRunner } from "@/modules/memberships/application/ports/membership-transaction-runner";
import type {
	StripeCheckoutSession,
	StripeGateway,
	StripeInvoice,
	StripeSubscription,
} from "@/modules/memberships/application/ports/stripe-gateway";
import type { SubscriptionRepository } from "@/modules/memberships/application/ports/subscription-repository";
import { createProcessCheckoutCompleted } from "@/modules/memberships/application/use-cases/process-checkout-completed";
import { createSyncSubscriptionStatus } from "@/modules/memberships/application/use-cases/sync-subscription-status";
import {
	asInviteId,
	asInviteToken,
	asStripeCheckoutSessionId,
	asStripeCustomerId,
	asStripeSubscriptionId,
	type InviteId,
} from "@/modules/memberships/domain/ids";
import type { MembershipInvite } from "@/modules/memberships/domain/invite";
import { createSubscriptionRepository } from "@/modules/memberships/infrastructure/drizzle/subscription-repository-drizzle";
import type { UserRepository } from "@/modules/users/application/ports/user-repository";
import type { PgliteTestDatabase } from "@/tests/support/pglite-test-db";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

const buildLogger = (): Logger => ({
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
	debug: vi.fn(),
	child: vi.fn().mockReturnThis(),
});

const STRIPE_SUB_ID = asStripeSubscriptionId("sub_test_sync_123");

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

async function seedUserAndInvite(
	testDb: PgliteTestDatabase,
	params: {
		email: string;
		phone: string;
		name: string;
		inviteToken: string;
		checkoutSessionId: string;
	},
): Promise<{ userId: UserId; inviteId: InviteId }> {
	const [testUser] = await testDb.db
		.insert(user)
		.values({
			email: params.email,
			phone: params.phone,
			name: params.name,
			kind: "internal",
			password: "hashed-password",
		})
		.returning();
	const userId = asUserId(testUser.id);

	const [dbInvite] = await testDb.db
		.insert(membershipInvite)
		.values({
			token: params.inviteToken,
			tokenHash: `hash_${params.inviteToken}`,
			userId: testUser.id,
			stripeCheckoutSessionId: params.checkoutSessionId,
		})
		.returning();
	const inviteId = asInviteId(dbInvite.id);

	return { userId, inviteId };
}

function buildMockInvite(params: {
	inviteId: InviteId;
	userId: UserId;
	inviteTokenRaw: string;
	checkoutSessionId: string;
	email: string;
	phone: string;
	name: string;
}): MembershipInvite {
	return {
		id: params.inviteId,
		userId: params.userId,
		token: asInviteToken(params.inviteTokenRaw),
		email: params.email,
		name: params.name,
		phone: params.phone,
		status: "pre_payment",
		stripeCustomerId: null,
		stripeCheckoutSessionId: asStripeCheckoutSessionId(
			params.checkoutSessionId,
		),
		trialDaysOverride: null,
		expiresAt: null,
		completedAt: null,
		revokedAt: null,
		createdAt: new Date("2026-01-01T00:00:00Z"),
		createdBy: null,
	};
}

function buildMockUserRepository(params: {
	userId: UserId;
	email: string;
	phone: string;
	name: string;
}): UserRepository {
	const defaultEmail = normalizedEmailSchema.parse(params.email);
	return {
		getByEmail: vi.fn().mockResolvedValue({
			id: params.userId,
			name: params.name,
			email: defaultEmail,
			phone: params.phone,
			kind: "internal" as const,
			status: "active" as const,
		}),
		getByPhone: vi.fn().mockResolvedValue(null),
		getById: vi.fn().mockResolvedValue(null),
		getCredentialsByEmail: vi.fn().mockResolvedValue(null),
		create: vi.fn(),
		update: vi.fn().mockResolvedValue({
			outcome: "updated",
			previous: {
				id: params.userId,
				name: params.name,
				email: defaultEmail,
				phone: params.phone,
				kind: "internal" as const,
				status: "pre_payment" as const,
			},
			updated: {
				id: params.userId,
				name: params.name,
				email: defaultEmail,
				phone: params.phone,
				kind: "internal" as const,
				status: "active" as const,
			},
		}),
		updateStatusIfCurrent: vi.fn().mockResolvedValue({ outcome: "updated" }),
		delete: vi.fn().mockResolvedValue(false),
		deleteByIdReturningUser: vi.fn().mockResolvedValue(null),
		countUsers: vi.fn().mockResolvedValue(0),
		listPaginated: vi.fn().mockResolvedValue({ users: [], total: 0 }),
	};
}

function buildMockInviteRepository(invite: MembershipInvite): InviteRepository {
	return {
		create: vi.fn().mockResolvedValue(invite),
		getById: vi.fn().mockResolvedValue(invite),
		getByToken: vi.fn().mockResolvedValue(invite),
		getByEmail: vi.fn().mockResolvedValue(invite),
		list: vi.fn().mockResolvedValue({ invites: [invite], total: 1 }),
		revoke: vi.fn().mockResolvedValue(invite),
		markCompleted: vi.fn().mockResolvedValue(invite),
		updateStripeSession: vi.fn().mockResolvedValue(invite),
		markExpired: vi.fn().mockResolvedValue(invite),
	};
}

describe("checkout → subscription sync integration", () => {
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

	it("creates subscription and syncs status from Stripe after checkout", async () => {
		const inviteTokenRaw = `token_${"S".repeat(32)}`;
		const checkoutSessionId = "cs_sync_test";
		const { userId, inviteId } = await seedUserAndInvite(testDb, {
			email: "member@example.com",
			phone: "+15555550123",
			name: "Member",
			inviteToken: inviteTokenRaw,
			checkoutSessionId,
		});

		const subscriptionRepository: SubscriptionRepository =
			createSubscriptionRepository({ db: testDb.db });

		const stripeSubscription: StripeSubscription = {
			id: STRIPE_SUB_ID,
			customerId: asStripeCustomerId("cus_test_sync"),
			status: "trialing",
			currentPeriodStart: new Date("2026-01-01T00:00:00Z"),
			currentPeriodEnd: new Date("2026-02-01T00:00:00Z"),
			trialEnd: new Date("2026-01-15T00:00:00Z"),
			canceledAt: null,
			latestInvoiceId: "in_sync_123",
		};
		const invoice: StripeInvoice = {
			id: "in_sync_123",
			hostedInvoiceUrl: "https://example.com/invoice",
			invoicePdf: null,
			status: "paid",
		};
		const session: StripeCheckoutSession = {
			id: asStripeCheckoutSessionId(checkoutSessionId),
			customerId: asStripeCustomerId("cus_test_sync"),
			customerEmail: "member@example.com",
			customerPhone: "+15555550123",
			subscriptionId: STRIPE_SUB_ID,
			status: "complete",
			metadata: { inviteToken: inviteTokenRaw, tierId: "tier_basic" },
		};

		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue(session),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue(invoice),
		});

		const invite = buildMockInvite({
			inviteId,
			userId,
			inviteTokenRaw,
			checkoutSessionId,
			email: "member@example.com",
			phone: "+15555550123",
			name: "Member",
		});
		const inviteRepository = buildMockInviteRepository(invite);
		const userRepository = buildMockUserRepository({
			userId,
			email: "member@example.com",
			phone: "+15555550123",
			name: "Member",
		});

		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};

		let idCounter = 0;
		const syncSubscriptionStatus = createSyncSubscriptionStatus({
			subscriptionRepository,
			stripeGateway,
			logger: buildLogger(),
		});

		const processCheckoutCompleted = createProcessCheckoutCompleted({
			stripeGateway,
			transactionRunner,
			emailGateway: { sendEmail: vi.fn().mockResolvedValue({ id: "e1" }) },
			sendCheckoutReceipt: false,
			clock: { now: vi.fn(() => new Date("2026-01-01T00:00:00Z")) },
			idGenerator: { generate: vi.fn(() => `sub-sync-${++idCounter}`) },
			logger: buildLogger(),
			getTierById: vi.fn().mockResolvedValue(null),
			whatsappRedirectUrl: "https://example.com/whatsapp",
			whatsappQrCodeUrl: null,
			brandImageUrl: undefined,
			brandHomepageUrl: undefined,
		});

		const result = await processCheckoutCompleted({
			sessionId: session.id,
		});
		expect(result.success).toBe(true);

		// Simulate what getWelcomePageData does: sync after checkout
		if (result.success && result.stripeSubscriptionId) {
			await syncSubscriptionStatus({
				stripeSubscriptionId: result.stripeSubscriptionId,
			});
		}

		const dbSubscription =
			await subscriptionRepository.getByStripeSubscriptionId(STRIPE_SUB_ID);
		expect(dbSubscription).not.toBeNull();
		expect(dbSubscription?.status).toBe("trialing");
		expect(dbSubscription?.stripeSubscriptionId).toBe(STRIPE_SUB_ID);
	});

	it("syncSubscriptionStatus returns updated false before checkout, then succeeds after", async () => {
		const inviteTokenRaw = `token_${"R".repeat(32)}`;
		const checkoutSessionId = "cs_race_test";
		const { userId, inviteId } = await seedUserAndInvite(testDb, {
			email: "race@example.com",
			phone: "+15555550999",
			name: "Race User",
			inviteToken: inviteTokenRaw,
			checkoutSessionId,
		});

		const subscriptionRepository: SubscriptionRepository =
			createSubscriptionRepository({ db: testDb.db });

		const stripeSubscription: StripeSubscription = {
			id: STRIPE_SUB_ID,
			customerId: asStripeCustomerId("cus_test_sync"),
			status: "trialing",
			currentPeriodStart: new Date("2026-01-01T00:00:00Z"),
			currentPeriodEnd: new Date("2026-02-01T00:00:00Z"),
			trialEnd: new Date("2026-01-15T00:00:00Z"),
			canceledAt: null,
			latestInvoiceId: "in_sync_123",
		};

		const stripeGateway = buildStripeGateway({
			getCheckoutSession: vi.fn().mockResolvedValue({
				id: asStripeCheckoutSessionId(checkoutSessionId),
				customerId: asStripeCustomerId("cus_test_sync"),
				customerEmail: "race@example.com",
				customerPhone: "+15555550999",
				subscriptionId: STRIPE_SUB_ID,
				status: "complete",
				metadata: { inviteToken: inviteTokenRaw, tierId: "tier_basic" },
			}),
			getSubscription: vi.fn().mockResolvedValue(stripeSubscription),
			getInvoice: vi.fn().mockResolvedValue({
				id: "in_sync_123",
				hostedInvoiceUrl: "https://example.com/invoice",
				invoicePdf: null,
				status: "paid",
			}),
		});

		const syncLogger = buildLogger();
		const syncSubscriptionStatus = createSyncSubscriptionStatus({
			subscriptionRepository,
			stripeGateway,
			logger: syncLogger,
		});

		// Simulate early webhook: syncSubscriptionStatus called before checkout
		const earlyResult = await syncSubscriptionStatus({
			stripeSubscriptionId: STRIPE_SUB_ID,
		});
		expect(earlyResult.updated).toBe(false);
		expect(syncLogger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "memberships.sync_subscription.subscription_not_found",
			}),
		);

		// Now run checkout which creates the subscription and calls syncSubscriptionStatus
		const invite = buildMockInvite({
			inviteId,
			userId,
			inviteTokenRaw,
			checkoutSessionId,
			email: "race@example.com",
			phone: "+15555550999",
			name: "Race User",
		});
		const inviteRepository = buildMockInviteRepository(invite);
		const userRepository = buildMockUserRepository({
			userId,
			email: "race@example.com",
			phone: "+15555550999",
			name: "Race User",
		});

		const transactionRunner: MembershipTransactionRunner = {
			run: vi.fn(async (fn) =>
				fn({ inviteRepository, subscriptionRepository, userRepository }),
			),
		};

		let idCounter = 0;
		const processCheckoutCompleted = createProcessCheckoutCompleted({
			stripeGateway,
			transactionRunner,
			emailGateway: { sendEmail: vi.fn().mockResolvedValue({ id: "e1" }) },
			sendCheckoutReceipt: false,
			clock: { now: vi.fn(() => new Date("2026-01-01T00:00:00Z")) },
			idGenerator: { generate: vi.fn(() => `sub-race-${++idCounter}`) },
			logger: buildLogger(),
			getTierById: vi.fn().mockResolvedValue(null),
			whatsappRedirectUrl: "https://example.com/whatsapp",
			whatsappQrCodeUrl: null,
			brandImageUrl: undefined,
			brandHomepageUrl: undefined,
		});

		const checkoutResult = await processCheckoutCompleted({
			sessionId: asStripeCheckoutSessionId(checkoutSessionId),
		});
		expect(checkoutResult.success).toBe(true);

		// Simulate deferred sync (what getWelcomePageData schedules via deferSync)
		if (checkoutResult.success && checkoutResult.stripeSubscriptionId) {
			await syncSubscriptionStatus({
				stripeSubscriptionId: checkoutResult.stripeSubscriptionId,
			});
		}

		// After checkout + sync, the subscription exists with Stripe's latest status
		const dbSubscription =
			await subscriptionRepository.getByStripeSubscriptionId(STRIPE_SUB_ID);
		expect(dbSubscription).not.toBeNull();
		expect(dbSubscription?.status).toBe("trialing");
	});
});
