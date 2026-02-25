import { describe, expect, it, vi } from "vitest";
import type { EmailGateway } from "@/modules/email";
import type { LoggerFactory } from "@/modules/kernel/observability";
import type {
	InviteRepository,
	MembershipTransactionRunner,
	StripeGateway,
	SubscriptionRepository,
} from "@/modules/memberships";
import type { UserRepository } from "@/modules/users";

function createInviteRepositoryStub(): InviteRepository {
	return {
		create: vi.fn(),
		getById: vi.fn(),
		getByToken: vi.fn(),
		getLatestByUserId: vi.fn(),
		getByEmail: vi.fn(),
		list: vi.fn(),
		revoke: vi.fn(),
		markCompleted: vi.fn(),
		updateStripeSession: vi.fn(),
		markExpired: vi.fn(),
	};
}

function createSubscriptionRepositoryStub(): SubscriptionRepository {
	return {
		create: vi.fn(),
		getById: vi.fn(),
		getByStripeSubscriptionId: vi.fn(),
		getByUserId: vi.fn(),
		getActiveByEmail: vi.fn(),
		update: vi.fn(),
		list: vi.fn(),
	};
}

function createStripeGatewayStub(): StripeGateway {
	return {
		createCheckoutSession: vi.fn(),
		getCheckoutSession: vi.fn(),
		getSubscription: vi.fn(),
		getInvoice: vi.fn(),
		expireCheckoutSession: vi.fn(),
		verifyWebhookSignature: vi.fn(),
	};
}

function createUserRepositoryStub(): UserRepository {
	return {
		getByEmail: vi.fn(),
		getByPhone: vi.fn(),
		getById: vi.fn(),
		getCredentialsByEmail: vi.fn(),
		create: vi.fn(),
		update: vi.fn(),
		delete: vi.fn(),
		deleteByIdReturningUser: vi.fn(),
		countUsers: vi.fn(),
		listPaginated: vi.fn(),
	};
}

function createEmailGatewayStub(): EmailGateway {
	return {
		sendEmail: vi.fn(),
	};
}

function createTransactionRunnerStub(): MembershipTransactionRunner {
	return {
		run: vi.fn(),
	};
}

function createLoggerStub(): LoggerFactory {
	return vi.fn(() => ({
		debug: vi.fn(),
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
	}));
}

describe("createMembershipUseCases", () => {
	it("returns all expected membership use cases", async () => {
		const { createMembershipUseCases } = await import(
			"@/modules/memberships/factory"
		);

		const useCases = createMembershipUseCases({
			inviteRepository: createInviteRepositoryStub(),
			subscriptionRepository: createSubscriptionRepositoryStub(),
			stripeGateway: createStripeGatewayStub(),
			userRepository: createUserRepositoryStub(),
			emailGateway: createEmailGatewayStub(),
			transactionRunner: createTransactionRunnerStub(),
			clock: { now: () => new Date("2025-01-01T00:00:00.000Z") },
			idGenerator: { generate: () => "test-id" },
			membershipConfig: {
				trialDays: 30,
				inviteExpiryDays: 7,
				checkoutSessionExpiryHours: 24,
				sendCheckoutReceipt: false,
				whatsappNumber: "+15550001111",
				whatsappQrCodeUrl: "https://example.com/qr",
				whatsappRedirectUrl: "https://example.com/whatsapp",
			},
			getAvailableTiers: vi.fn(),
			getTierById: vi.fn(),
			baseUrl: "https://example.com",
			createLogger: createLoggerStub(),
		});

		expect(useCases).toHaveProperty("validateInvite");
		expect(useCases).toHaveProperty("createCheckoutSession");
		expect(useCases).toHaveProperty("processCheckoutCompleted");
		expect(useCases).toHaveProperty("expireCheckoutSessionInvite");
		expect(useCases).toHaveProperty("syncSubscriptionStatus");
		expect(useCases).toHaveProperty("getWelcomePageData");
		expect(useCases).toHaveProperty("createInvite");
		expect(useCases).toHaveProperty("listInvites");
		expect(useCases).toHaveProperty("revokeInvite");
		expect(useCases).toHaveProperty("listSubscriptions");
		expect(useCases).toHaveProperty("sendPaymentLink");
		expect(useCases).toHaveProperty("getPaymentLink");
	});

	it("uses injected createLogger for all logger-backed use cases", async () => {
		const { createMembershipUseCases } = await import(
			"@/modules/memberships/factory"
		);
		const createLogger = createLoggerStub();

		createMembershipUseCases({
			inviteRepository: createInviteRepositoryStub(),
			subscriptionRepository: createSubscriptionRepositoryStub(),
			stripeGateway: createStripeGatewayStub(),
			userRepository: createUserRepositoryStub(),
			emailGateway: createEmailGatewayStub(),
			transactionRunner: createTransactionRunnerStub(),
			clock: { now: () => new Date("2025-01-01T00:00:00.000Z") },
			idGenerator: { generate: () => "test-id" },
			membershipConfig: {
				trialDays: 30,
				inviteExpiryDays: 7,
				checkoutSessionExpiryHours: 24,
				sendCheckoutReceipt: false,
				whatsappNumber: "+15550001111",
				whatsappQrCodeUrl: "https://example.com/qr",
				whatsappRedirectUrl: "https://example.com/whatsapp",
			},
			getAvailableTiers: vi.fn(),
			getTierById: vi.fn(),
			baseUrl: "https://example.com",
			createLogger,
		});

		expect(createLogger).toHaveBeenCalledWith("memberships.validate_invite");
		expect(createLogger).toHaveBeenCalledWith(
			"memberships.create_checkout_session",
		);
		expect(createLogger).toHaveBeenCalledWith("memberships.process_checkout");
		expect(createLogger).toHaveBeenCalledWith(
			"memberships.expire_checkout_session_invite",
		);
		expect(createLogger).toHaveBeenCalledWith("memberships.sync_subscription");
		expect(createLogger).toHaveBeenCalledWith(
			"memberships.get_welcome_page_data",
		);
		expect(createLogger).toHaveBeenCalledWith("memberships.create_invite");
		expect(createLogger).toHaveBeenCalledWith("memberships.list_invites");
		expect(createLogger).toHaveBeenCalledWith("memberships.revoke_invite");
		expect(createLogger).toHaveBeenCalledWith("memberships.list_subscriptions");
		expect(createLogger).toHaveBeenCalledWith(
			"memberships.send_payment_link_whatsapp",
		);
		expect(createLogger).toHaveBeenCalledWith("memberships.get_payment_link");
	});
});
