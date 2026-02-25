import { describe, expect, it, vi } from "vitest";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { asUserId } from "@/modules/kernel/domain/ids";
import type { InviteRepository } from "@/modules/memberships/application/ports/invite-repository";
import { createRevokeInvite } from "@/modules/memberships/application/use-cases/revoke-invite";
import { asInviteId } from "@/modules/memberships/domain/ids";
import type { MembershipInvite } from "@/modules/memberships/domain/invite";
import type { UserRepository } from "@/modules/users/application/ports/user-repository";

function createMockInvite(
	overrides: Partial<MembershipInvite> = {},
): MembershipInvite {
	return {
		id: asInviteId("test-id"),
		userId: asUserId("user-123"),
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

function createMockClock(now = new Date()): Clock {
	return {
		now: vi.fn().mockReturnValue(now),
	};
}

function createMockUserRepository(): UserRepository {
	return {
		getByEmail: vi.fn(),
		getByPhone: vi.fn(),
		getById: vi.fn(),
		getCredentialsByEmail: vi.fn(),
		create: vi.fn(),
		update: vi.fn().mockResolvedValue({ outcome: "updated" }),
		delete: vi.fn(),
		deleteByIdReturningUser: vi.fn(),
		countUsers: vi.fn(),
		listPaginated: vi.fn(),
	};
}

describe("revokeInvite use case", () => {
	it("revokes a pending invite", async () => {
		const now = new Date("2024-01-15T10:00:00Z");
		const inviteId = asInviteId("inv-123");
		const revokedInvite = createMockInvite({
			id: inviteId,
			status: "revoked",
			revokedAt: now,
		});

		const inviteRepository = createMockInviteRepository();
		vi.mocked(inviteRepository.revoke).mockResolvedValue(revokedInvite);
		const userRepository = createMockUserRepository();

		const clock = createMockClock(now);

		const revokeInvite = createRevokeInvite({
			inviteRepository,
			userRepository,
			clock,
		});
		const result = await revokeInvite({ inviteId });

		expect(result.invite).toEqual(revokedInvite);
		expect(inviteRepository.revoke).toHaveBeenCalledWith(inviteId, now);
		expect(userRepository.update).toHaveBeenCalledWith({
			id: revokedInvite.userId,
			status: "revoked",
		});
		expect(clock.now).toHaveBeenCalled();
	});

	it("returns null for non-existent invite", async () => {
		const now = new Date();
		const inviteId = asInviteId("inv-nonexistent");

		const inviteRepository = createMockInviteRepository();
		vi.mocked(inviteRepository.revoke).mockResolvedValue(null);
		const userRepository = createMockUserRepository();

		const clock = createMockClock(now);

		const revokeInvite = createRevokeInvite({
			inviteRepository,
			userRepository,
			clock,
		});
		const result = await revokeInvite({ inviteId });

		expect(result.invite).toBeNull();
	});

	it("returns null for already completed invite", async () => {
		const now = new Date();
		const inviteId = asInviteId("inv-completed");

		const inviteRepository = createMockInviteRepository();
		vi.mocked(inviteRepository.revoke).mockResolvedValue(null);
		const userRepository = createMockUserRepository();

		const clock = createMockClock(now);

		const revokeInvite = createRevokeInvite({
			inviteRepository,
			userRepository,
			clock,
		});
		const result = await revokeInvite({ inviteId });

		expect(result.invite).toBeNull();
		expect(inviteRepository.revoke).toHaveBeenCalledWith(inviteId, now);
	});
});
