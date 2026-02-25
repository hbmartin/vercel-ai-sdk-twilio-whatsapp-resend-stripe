import { describe, expect, it, vi } from "vitest";
import type { InviteRepository } from "@/modules/memberships/application/ports/invite-repository";
import {
	createListInvites,
	type ListInvites,
} from "@/modules/memberships/application/use-cases/list-invites";
import { asInviteId } from "@/modules/memberships/domain/ids";
import type { MembershipInvite } from "@/modules/memberships/domain/invite";

function createMockInvite(
	overrides: Partial<MembershipInvite> = {},
): MembershipInvite {
	return {
		id: asInviteId("test-id"),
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

describe("listInvites use case", () => {
	it("lists invites without filters", async () => {
		const mockInvites = [
			createMockInvite({ id: asInviteId("inv-1") }),
			createMockInvite({ id: asInviteId("inv-2") }),
		];

		const inviteRepository = createMockInviteRepository();
		vi.mocked(inviteRepository.list).mockResolvedValue({
			invites: mockInvites,
			total: 2,
		});

		const listInvites = createListInvites({ inviteRepository });
		const result = await listInvites({});

		expect(result.invites).toHaveLength(2);
		expect(result.total).toBe(2);
		expect(inviteRepository.list).toHaveBeenCalledWith({
			filters: {
				status: undefined,
				search: undefined,
			},
			limit: undefined,
			offset: undefined,
		});
	});

	it("lists invites with status filter", async () => {
		const mockInvites = [createMockInvite({ status: "pre_payment" })];

		const inviteRepository = createMockInviteRepository();
		vi.mocked(inviteRepository.list).mockResolvedValue({
			invites: mockInvites,
			total: 1,
		});

		const listInvites = createListInvites({ inviteRepository });
		const result = await listInvites({ status: "pre_payment" });

		expect(result.invites).toHaveLength(1);
		expect(inviteRepository.list).toHaveBeenCalledWith({
			filters: {
				status: "pre_payment",
				search: undefined,
			},
			limit: undefined,
			offset: undefined,
		});
	});

	it("lists invites with search filter", async () => {
		const inviteRepository = createMockInviteRepository();
		vi.mocked(inviteRepository.list).mockResolvedValue({
			invites: [],
			total: 0,
		});

		const listInvites = createListInvites({ inviteRepository });
		await listInvites({ search: "test@example.com" });

		expect(inviteRepository.list).toHaveBeenCalledWith({
			filters: {
				status: undefined,
				search: "test@example.com",
			},
			limit: undefined,
			offset: undefined,
		});
	});

	it("lists invites with pagination", async () => {
		const inviteRepository = createMockInviteRepository();
		vi.mocked(inviteRepository.list).mockResolvedValue({
			invites: [],
			total: 100,
		});

		const listInvites = createListInvites({ inviteRepository });
		await listInvites({ limit: 10, offset: 20 });

		expect(inviteRepository.list).toHaveBeenCalledWith({
			filters: {
				status: undefined,
				search: undefined,
			},
			limit: 10,
			offset: 20,
		});
	});

	it("lists invites with all params", async () => {
		const inviteRepository = createMockInviteRepository();
		vi.mocked(inviteRepository.list).mockResolvedValue({
			invites: [],
			total: 0,
		});

		const listInvites = createListInvites({ inviteRepository });
		const params: ListInvites.Params = {
			status: "active",
			search: "john",
			limit: 25,
			offset: 50,
		};
		await listInvites(params);

		expect(inviteRepository.list).toHaveBeenCalledWith({
			filters: {
				status: "active",
				search: "john",
			},
			limit: 25,
			offset: 50,
		});
	});
});
