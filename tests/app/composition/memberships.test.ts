import { beforeEach, describe, expect, it, vi } from "vitest";
import { asUserId } from "@/modules/kernel/domain";
import { externalRefSchema, externalServiceIdSchema } from "@/modules/users";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => {
	const updateExternalInviteStatus = vi.fn(async () => ({ outcome: "synced" }));
	const getExternalUserUseCases = vi.fn(() => ({
		updateExternalInviteStatus,
	}));

	const createMembershipUseCases = vi.fn(() => ({
		validateInvite: vi.fn(),
		createCheckoutSession: vi.fn(),
		processCheckoutCompleted: vi.fn(),
		expireCheckoutSessionInvite: vi.fn(),
		syncSubscriptionStatus: vi.fn(),
		getWelcomePageData: vi.fn(),
		createInvite: vi.fn(),
		listInvites: vi.fn(),
		revokeInvite: vi.fn(),
		listSubscriptions: vi.fn(),
		sendPaymentLink: vi.fn(),
		getPaymentLink: vi.fn(),
	}));

	const checkoutLogger = {
		debug: vi.fn(),
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
	};

	const createLogger = vi.fn((name?: string) => {
		if (name === "memberships.process_checkout") {
			return checkoutLogger;
		}

		return {
			debug: vi.fn(),
			info: vi.fn(),
			warn: vi.fn(),
			error: vi.fn(),
		};
	});

	const getObservability = vi.fn(() => ({
		createLogger,
	}));

	return {
		createInviteRepository: vi.fn(() => ({})),
		createSubscriptionRepository: vi.fn(() => ({})),
		createUserRepository: vi.fn(() => ({
			getById: vi.fn(),
		})),
		createMembershipTransactionRunner: vi.fn(() => ({})),
		createStripeGateway: vi.fn(() => ({})),
		createWhatsAppMessenger: vi.fn(() => ({})),
		getEmailActionDeps: vi.fn(() => ({ emailGateway: {} })),
		getMembershipConfig: vi.fn(() => ({
			trialDays: 30,
			inviteExpiryDays: 7,
			checkoutSessionExpiryHours: 24,
			sendCheckoutReceipt: false,
			whatsappNumber: "+15555555555",
			whatsappQrCodeUrl: "https://example.com/qr",
			whatsappRedirectUrl: "https://example.com/whatsapp",
		})),
		deriveBaseUrl: vi.fn(() => "https://example.com"),
		getStripeConfigOrThrow: vi.fn(() => ({
			secretKey: "stripe-secret",
			webhookSecret: "stripe-webhook",
			publishableKey: "stripe-publishable",
			priceIdMonthly: "price-monthly",
			priceIdYearly: "price-yearly",
			priceIdFoundation: "price-foundation",
			successUrl: "https://example.com/success",
			cancelUrl: "https://example.com/cancel",
		})),
		isStripeConfigured: vi.fn(() => true),
		isMembershipConfigured: vi.fn(() => true),
		getAvailableTiers: vi.fn(async () => []),
		getTierById: vi.fn(async () => null),
		getDefaultClock: vi.fn(() => ({
			now: () => new Date("2025-01-01T00:00:00Z"),
		})),
		getBrandImageUrl: vi.fn(() => "https://example.com/brand.png"),
		createMembershipUseCases,
		getExternalUserUseCases,
		updateExternalInviteStatus,
		getAttioListAuthorityConfig: vi.fn(() => null),
		getObservability,
		checkoutLogger,
	};
});

vi.mock("@/modules/branding", () => ({
	brandName: "COOLHAUS",
	brandHomepageUrl: "https://coolhaus.example",
}));

vi.mock("@/modules/email/config/server", () => ({
	getBrandImageUrl: mocks.getBrandImageUrl,
}));

vi.mock("@/modules/memberships", () => ({
	createMembershipUseCases: mocks.createMembershipUseCases,
}));

vi.mock("@/modules/memberships/config/server", () => ({
	getMembershipConfig: mocks.getMembershipConfig,
	deriveBaseUrl: mocks.deriveBaseUrl,
	getStripeConfigOrThrow: mocks.getStripeConfigOrThrow,
	getStripeConfig: mocks.getStripeConfigOrThrow,
	isMembershipConfigured: mocks.isMembershipConfigured,
	isStripeConfigured: mocks.isStripeConfigured,
}));

vi.mock("@/modules/memberships/config/tiers", () => ({
	getAvailableTiers: mocks.getAvailableTiers,
	getTierById: mocks.getTierById,
}));

vi.mock("@/modules/external-users/config", () => ({
	getAttioListAuthorityConfig: mocks.getAttioListAuthorityConfig,
}));

vi.mock(
	"@/modules/memberships/infrastructure/drizzle/invite-repository-drizzle",
	() => ({
		createInviteRepository: mocks.createInviteRepository,
	}),
);

vi.mock(
	"@/modules/memberships/infrastructure/drizzle/subscription-repository-drizzle",
	() => ({
		createSubscriptionRepository: mocks.createSubscriptionRepository,
	}),
);

vi.mock(
	"@/modules/users/infrastructure/drizzle/user-repository-drizzle",
	() => ({
		createUserRepository: mocks.createUserRepository,
	}),
);

vi.mock(
	"@/modules/memberships/infrastructure/transaction/membership-transaction-runner",
	() => ({
		createMembershipTransactionRunner: mocks.createMembershipTransactionRunner,
	}),
);

vi.mock(
	"@/modules/memberships/infrastructure/stripe/stripe-gateway-adapter",
	() => ({
		createStripeGateway: mocks.createStripeGateway,
	}),
);

vi.mock("@/modules/whatsapp/infrastructure/twilio/whatsapp-messenger", () => ({
	createWhatsAppMessenger: mocks.createWhatsAppMessenger,
}));

vi.mock("@/app/composition/email", () => ({
	getEmailActionDeps: mocks.getEmailActionDeps,
}));

vi.mock("@/app/composition/clock", () => ({
	getDefaultClock: mocks.getDefaultClock,
}));

vi.mock("@/app/composition/external-users", () => ({
	getExternalUserUseCases: mocks.getExternalUserUseCases,
}));

vi.mock("@/app/composition/observability", () => ({
	getObservability: mocks.getObservability,
}));

describe("app/composition/memberships", () => {
	beforeEach(() => {
		vi.resetModules();
		vi.clearAllMocks();
		mocks.isStripeConfigured.mockReturnValue(true);
		mocks.isMembershipConfigured.mockReturnValue(true);
		mocks.checkoutLogger.debug.mockClear();
		mocks.checkoutLogger.info.mockClear();
		mocks.checkoutLogger.warn.mockClear();
		mocks.checkoutLogger.error.mockClear();
	});

	it("does not initialize external user use cases when membership use cases are created", async () => {
		const { requireMembershipUseCases } = await import(
			"@/app/composition/memberships"
		);

		requireMembershipUseCases();

		expect(mocks.getExternalUserUseCases).not.toHaveBeenCalled();
		expect(mocks.createMembershipUseCases).toHaveBeenCalledTimes(1);
	});

	it("initializes external user use cases only when invite status notifier executes", async () => {
		const { requireMembershipUseCases } = await import(
			"@/app/composition/memberships"
		);
		const externalRef = externalRefSchema.parse("ext-123");
		const externalSource = externalServiceIdSchema.parse("attio-list");

		requireMembershipUseCases();

		const [dependencies] = mocks.createMembershipUseCases.mock.calls[0] ?? [];
		expect(dependencies).toBeDefined();
		expect(dependencies.notifyExternalInviteStatus).toBeDefined();

		await dependencies.notifyExternalInviteStatus({
			externalRef,
			externalSource,
		});

		expect(mocks.getExternalUserUseCases).toHaveBeenCalledTimes(1);
		expect(mocks.updateExternalInviteStatus).toHaveBeenCalledWith({
			externalRef,
			externalSource,
		});
	});

	it("returns null when memberships are not fully configured", async () => {
		mocks.isStripeConfigured.mockReturnValue(true);
		mocks.isMembershipConfigured.mockReturnValue(false);

		const { getMembershipUseCasesIfConfigured } = await import(
			"@/app/composition/memberships"
		);

		const membershipUseCases = getMembershipUseCasesIfConfigured();

		expect(membershipUseCases).toBeNull();
		expect(mocks.createMembershipUseCases).not.toHaveBeenCalled();
	});

	it("initializes post-payment status sync on demand with post-payment Attio status", async () => {
		mocks.getAttioListAuthorityConfig.mockReturnValue({
			apiKey: "attio-api-key",
			listId: "list-123",
			inviteStatusId: "status-invited",
			postPaymentStatusId: "status-post-payment",
		});
		const userRepository = {
			getById: vi.fn().mockResolvedValue({
				id: asUserId("user-1"),
				kind: "external",
				externalRef: externalRefSchema.parse("ext-456"),
				externalSource: externalServiceIdSchema.parse("attio-list"),
			}),
		};
		mocks.createUserRepository.mockReturnValue(userRepository);

		const { requireMembershipUseCases } = await import(
			"@/app/composition/memberships"
		);
		requireMembershipUseCases();

		const [dependencies] = mocks.createMembershipUseCases.mock.calls[0] ?? [];
		expect(dependencies).toBeDefined();
		expect(dependencies.notifyExternalPostPaymentStatus).toBeDefined();

		await dependencies.notifyExternalPostPaymentStatus({
			userId: asUserId("user-1"),
		});

		expect(mocks.getExternalUserUseCases).toHaveBeenCalledWith({
			attioListAuthorityConfig: {
				apiKey: "attio-api-key",
				listId: "list-123",
				inviteStatusId: "status-post-payment",
				postPaymentStatusId: "status-post-payment",
			},
		});
		expect(mocks.updateExternalInviteStatus).toHaveBeenCalledWith({
			externalRef: externalRefSchema.parse("ext-456"),
			externalSource: externalServiceIdSchema.parse("attio-list"),
		});
		expect(mocks.checkoutLogger.info).toHaveBeenCalledWith({
			event: "memberships.process_checkout.external_status_update_outcome",
			details: {
				userId: asUserId("user-1"),
				outcome: "synced",
			},
		});
	});

	it("logs a warning when post-payment external status sync fails", async () => {
		mocks.getAttioListAuthorityConfig.mockReturnValue({
			apiKey: "attio-api-key",
			listId: "list-123",
			inviteStatusId: "status-invited",
			postPaymentStatusId: "status-post-payment",
		});
		mocks.updateExternalInviteStatus.mockResolvedValueOnce({
			outcome: "failed",
			error: "attio request failed",
		});
		const userRepository = {
			getById: vi.fn().mockResolvedValue({
				id: asUserId("user-1"),
				kind: "external",
				externalRef: externalRefSchema.parse("ext-456"),
				externalSource: externalServiceIdSchema.parse("attio-list"),
			}),
		};
		mocks.createUserRepository.mockReturnValue(userRepository);

		const { requireMembershipUseCases } = await import(
			"@/app/composition/memberships"
		);
		requireMembershipUseCases();

		const [dependencies] = mocks.createMembershipUseCases.mock.calls[0] ?? [];
		expect(dependencies).toBeDefined();
		expect(dependencies.notifyExternalPostPaymentStatus).toBeDefined();

		await dependencies.notifyExternalPostPaymentStatus({
			userId: asUserId("user-1"),
		});

		expect(mocks.checkoutLogger.warn).toHaveBeenCalledWith({
			event: "memberships.process_checkout.external_status_update_failed",
			error: "attio request failed",
			details: {
				userId: asUserId("user-1"),
				outcome: "failed",
			},
		});
	});

	it("skips post-payment sync when post-payment Attio status is not configured", async () => {
		mocks.getAttioListAuthorityConfig.mockReturnValue({
			apiKey: "attio-api-key",
			listId: "list-123",
			inviteStatusId: "status-invited",
			postPaymentStatusId: undefined,
		});
		const userRepository = {
			getById: vi.fn(),
		};
		mocks.createUserRepository.mockReturnValue(userRepository);

		const { requireMembershipUseCases } = await import(
			"@/app/composition/memberships"
		);
		requireMembershipUseCases();

		const [dependencies] = mocks.createMembershipUseCases.mock.calls[0] ?? [];
		expect(dependencies).toBeDefined();

		await dependencies.notifyExternalPostPaymentStatus({
			userId: asUserId("user-1"),
		});

		expect(userRepository.getById).not.toHaveBeenCalled();
		expect(mocks.getExternalUserUseCases).not.toHaveBeenCalled();
	});
});
