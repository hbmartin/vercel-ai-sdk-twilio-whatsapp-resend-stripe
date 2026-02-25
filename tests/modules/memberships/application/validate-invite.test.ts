import { describe, expect, it, vi } from "vitest";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { asUserId } from "@/modules/kernel/domain/ids";
import type { InviteRepository } from "@/modules/memberships/application/ports/invite-repository";
import type { SubscriptionRepository } from "@/modules/memberships/application/ports/subscription-repository";
import { createValidateInvite } from "@/modules/memberships/application/use-cases/validate-invite";
import {
	ActiveSubscriptionExistsError,
	InviteAlreadyUsedError,
	InviteExpiredError,
	InviteNotFoundError,
	InviteRevokedError,
} from "@/modules/memberships/domain/errors";
import {
	asInviteId,
	asInviteToken,
	asMembershipSubscriptionId,
	asMembershipTierId,
	asStripeCustomerId,
	asStripePriceId,
	asStripeSubscriptionId,
} from "@/modules/memberships/domain/ids";
import type { MembershipInviteWithToken } from "@/modules/memberships/domain/invite";
import type { MembershipSubscription } from "@/modules/memberships/domain/subscription";
import type { MembershipTier } from "@/modules/memberships/domain/tier";
import type { UserRepository } from "@/modules/users/application/ports/user-repository";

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
		getByUserId: vi.fn(),
		getActiveByEmail: vi.fn(),
		update: vi.fn(),
		list: vi.fn(),
	};
}

function createMockUserRepository(): UserRepository {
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

function createMockClock(now = new Date()): Clock {
	return {
		now: vi.fn().mockReturnValue(now),
	};
}

function createMockTier(
	overrides: Partial<MembershipTier> = {},
): MembershipTier {
	return {
		id: asMembershipTierId("standard"),
		name: "Standard",
		displayPrice: "$100/year",
		billingPeriod: "annual",
		trialDays: 30,
		benefits: ["Benefit 1"],
		stripePriceId: asStripePriceId("price_123"),
		...overrides,
	};
}

describe("validateInvite use case", () => {
	const defaultToken = asInviteToken("a".repeat(48));

	function createDependencies() {
		const inviteRepository = createMockInviteRepository();
		const subscriptionRepository = createMockSubscriptionRepository();
		const userRepository = createMockUserRepository();
		const clock = createMockClock();
		const tiers = [createMockTier()];
		const getAvailableTiers = vi.fn().mockResolvedValue(tiers);

		return {
			inviteRepository,
			subscriptionRepository,
			userRepository,
			clock,
			getAvailableTiers,
		};
	}

	it("validates a pending invite successfully", async () => {
		const deps = createDependencies();
		const invite = createMockInviteWithToken({ token: defaultToken });
		const tiers = [createMockTier()];

		vi.mocked(deps.inviteRepository.getByToken).mockResolvedValue(invite);
		vi.mocked(deps.subscriptionRepository.getActiveByEmail).mockResolvedValue(
			null,
		);
		deps.getAvailableTiers.mockResolvedValue(tiers);

		const validateInvite = createValidateInvite(deps);
		const result = await validateInvite({ token: defaultToken });

		expect(result.invite).toEqual(invite);
		expect(result.availableTiers).toEqual(tiers);
	});

	it("throws InviteNotFoundError when invite does not exist", async () => {
		const deps = createDependencies();

		vi.mocked(deps.inviteRepository.getByToken).mockResolvedValue(null);

		const validateInvite = createValidateInvite(deps);

		await expect(validateInvite({ token: defaultToken })).rejects.toThrow(
			InviteNotFoundError,
		);
	});

	it("throws ActiveSubscriptionExistsError when active subscription exists", async () => {
		const deps = createDependencies();
		const invite = createMockInviteWithToken({ token: defaultToken });
		const activeSubscription: MembershipSubscription = {
			id: asMembershipSubscriptionId("sub-123"),
			userId: asUserId("user-123"),
			inviteId: null,
			stripeSubscriptionId: asStripeSubscriptionId("sub_stripe123"),
			stripeCustomerId: asStripeCustomerId("cus_test123"),
			stripeInvoiceId: null,
			stripeInvoiceUrl: null,
			status: "active",
			tierId: asMembershipTierId("standard"),
			currentPeriodStart: new Date(),
			currentPeriodEnd: new Date(),
			trialEnd: null,
			canceledAt: null,
			createdAt: new Date(),
			updatedAt: new Date(),
		};

		vi.mocked(deps.inviteRepository.getByToken).mockResolvedValue(invite);
		vi.mocked(deps.subscriptionRepository.getActiveByEmail).mockResolvedValue(
			activeSubscription,
		);

		const validateInvite = createValidateInvite(deps);

		await expect(validateInvite({ token: defaultToken })).rejects.toThrow(
			ActiveSubscriptionExistsError,
		);
	});

	it("throws InviteExpiredError when invite is expired", async () => {
		const deps = createDependencies();
		const now = new Date("2024-01-15T10:00:00Z");
		const pastDate = new Date("2024-01-14T10:00:00Z");
		const invite = createMockInviteWithToken({
			token: defaultToken,
			expiresAt: pastDate,
		});

		vi.mocked(deps.clock.now).mockReturnValue(now);
		vi.mocked(deps.inviteRepository.getByToken).mockResolvedValue(invite);

		const validateInvite = createValidateInvite(deps);

		await expect(validateInvite({ token: defaultToken })).rejects.toThrow(
			InviteExpiredError,
		);
		expect(deps.userRepository.update).toHaveBeenCalledWith({
			id: invite.userId,
			status: "expired",
		});
	});

	it("throws InviteRevokedError when invite is revoked", async () => {
		const deps = createDependencies();
		const invite = createMockInviteWithToken({
			token: defaultToken,
			status: "revoked",
			revokedAt: new Date(),
		});

		vi.mocked(deps.inviteRepository.getByToken).mockResolvedValue(invite);

		const validateInvite = createValidateInvite(deps);

		await expect(validateInvite({ token: defaultToken })).rejects.toThrow(
			InviteRevokedError,
		);
		expect(deps.userRepository.update).not.toHaveBeenCalled();
	});

	it("throws InviteAlreadyUsedError when invite is completed", async () => {
		const deps = createDependencies();
		const invite = createMockInviteWithToken({
			token: defaultToken,
			status: "active",
			expiresAt: new Date("2024-01-14T10:00:00Z"),
			completedAt: new Date(),
		});

		vi.mocked(deps.inviteRepository.getByToken).mockResolvedValue(invite);

		const validateInvite = createValidateInvite(deps);

		await expect(validateInvite({ token: defaultToken })).rejects.toThrow(
			InviteAlreadyUsedError,
		);
		expect(deps.userRepository.update).not.toHaveBeenCalled();
	});

	it("returns available tiers from getAvailableTiers function", async () => {
		const deps = createDependencies();
		const invite = createMockInviteWithToken({ token: defaultToken });
		const customTiers = [
			createMockTier({ id: asMembershipTierId("basic"), name: "Basic" }),
			createMockTier({ id: asMembershipTierId("premium"), name: "Premium" }),
		];

		vi.mocked(deps.inviteRepository.getByToken).mockResolvedValue(invite);
		vi.mocked(deps.subscriptionRepository.getActiveByEmail).mockResolvedValue(
			null,
		);
		deps.getAvailableTiers.mockResolvedValue(customTiers);

		const validateInvite = createValidateInvite(deps);
		const result = await validateInvite({ token: defaultToken });

		expect(result.availableTiers).toEqual(customTiers);
		expect(deps.getAvailableTiers).toHaveBeenCalled();
	});

	it("applies invite trialDaysOverride to all returned tiers", async () => {
		const deps = createDependencies();
		const invite = createMockInviteWithToken({
			token: defaultToken,
			trialDaysOverride: 12,
		});
		const tiers = [
			createMockTier({ id: asMembershipTierId("basic"), trialDays: 30 }),
			createMockTier({ id: asMembershipTierId("premium"), trialDays: 7 }),
		];

		vi.mocked(deps.inviteRepository.getByToken).mockResolvedValue(invite);
		vi.mocked(deps.subscriptionRepository.getActiveByEmail).mockResolvedValue(
			null,
		);
		deps.getAvailableTiers.mockResolvedValue(tiers);

		const validateInvite = createValidateInvite(deps);
		const result = await validateInvite({ token: defaultToken });

		expect(result.availableTiers).toEqual([
			expect.objectContaining({
				id: asMembershipTierId("basic"),
				trialDays: 12,
			}),
			expect.objectContaining({
				id: asMembershipTierId("premium"),
				trialDays: 12,
			}),
		]);
	});
});
