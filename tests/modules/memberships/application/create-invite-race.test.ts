import { describe, expect, it, vi } from "vitest";
import type { EmailGateway } from "@/modules/email";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { asUserId } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import type { InviteRepository } from "@/modules/memberships/application/ports/invite-repository";
import { createCreateInvite } from "@/modules/memberships/application/use-cases/create-invite";
import { UserAlreadyExistsError } from "@/modules/memberships/domain";
import { asInviteId, asInviteToken } from "@/modules/memberships/domain/ids";
import type { MembershipInviteWithToken } from "@/modules/memberships/domain/invite";
import type { UserRepository } from "@/modules/users";
import {
	asExternalRef,
	DuplicateUserError,
	externalServiceIdSchema,
} from "@/modules/users";

function createClock(now: Date): Clock {
	return {
		now: vi.fn(() => now),
	};
}

function createLogger(): Logger {
	return {
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
		debug: vi.fn(),
		child: vi.fn().mockReturnThis(),
	};
}

function createEmailGateway(): EmailGateway {
	return {
		sendEmail: vi.fn().mockResolvedValue({ id: "email-id" }),
	};
}

function createInviteRepository(): InviteRepository {
	const invite: MembershipInviteWithToken = {
		id: asInviteId("invite-1"),
		userId: asUserId("user-1"),
		token: asInviteToken("a".repeat(48)),
		email: "member@example.com",
		name: "Member User",
		phone: "+15551234567",
		status: "pre_payment",
		stripeCustomerId: null,
		stripeCheckoutSessionId: null,
		trialDaysOverride: null,
		expiresAt: new Date("2026-03-01T00:00:00.000Z"),
		completedAt: null,
		revokedAt: null,
		createdAt: new Date("2026-02-01T00:00:00.000Z"),
		createdBy: null,
	};

	return {
		create: vi.fn().mockResolvedValue(invite),
		getById: vi.fn().mockResolvedValue(invite),
		getByToken: vi.fn().mockResolvedValue(invite),
		getLatestByUserId: vi.fn().mockResolvedValue(invite),
		getByEmail: vi.fn().mockResolvedValue(invite),
		list: vi.fn().mockResolvedValue({ invites: [invite], total: 1 }),
		revoke: vi.fn().mockResolvedValue(invite),
		markCompleted: vi.fn().mockResolvedValue(invite),
		updateStripeSession: vi.fn().mockResolvedValue(invite),
		markExpired: vi.fn().mockResolvedValue(invite),
	};
}

function createUserRepository(
	overrides: Partial<UserRepository> = {},
): UserRepository {
	return {
		getByEmail: vi.fn().mockResolvedValue(null),
		getByPhone: vi.fn().mockResolvedValue(null),
		getById: vi.fn().mockResolvedValue(null),
		getCredentialsByEmail: vi.fn().mockResolvedValue(null),
		create: vi.fn(),
		update: vi.fn().mockResolvedValue({ outcome: "not_found" }),
		delete: vi.fn().mockResolvedValue(false),
		deleteByIdReturningUser: vi.fn().mockResolvedValue(null),
		countUsers: vi.fn().mockResolvedValue(0),
		listPaginated: vi.fn().mockResolvedValue({ users: [], total: 0 }),
		...overrides,
	};
}

describe("createInvite race handling", () => {
	it("maps DuplicateUserError during create to UserAlreadyExistsError", async () => {
		const inviteRepository = createInviteRepository();
		const userRepository = createUserRepository({
			create: vi.fn().mockRejectedValue(
				new DuplicateUserError({
					email: "member@example.com",
					phone: "+15551234567",
					conflictField: "email",
				}),
			),
		});
		const createInvite = createCreateInvite({
			inviteRepository,
			userRepository,
			clock: createClock(new Date("2026-02-11T12:00:00.000Z")),
			inviteExpiryDays: 7,
			emailGateway: createEmailGateway(),
			whatsappRedirectUrl: "https://example.com/whatsapp",
			logger: createLogger(),
		});

		await expect(
			createInvite({
				email: "member@example.com",
				name: "Member User",
				phone: "+15551234567",
				externalRef: asExternalRef("external-1"),
				externalSource: externalServiceIdSchema.parse("attio"),
			}),
		).rejects.toBeInstanceOf(UserAlreadyExistsError);

		expect(inviteRepository.create).not.toHaveBeenCalled();
	});
});
