import { describe, expect, it, vi } from "vitest";
import { asUserId } from "@/modules/kernel/domain/ids";
import type {
	SubscriptionRepository,
	SubscriptionWithUser,
} from "@/modules/memberships/application/ports/subscription-repository";
import { createListSubscriptions } from "@/modules/memberships/application/use-cases/list-subscriptions";
import {
	asMembershipSubscriptionId,
	asMembershipTierId,
	asStripeCustomerId,
	asStripeSubscriptionId,
} from "@/modules/memberships/domain/ids";

function createMockSubscriptionWithUser(
	overrides: Partial<SubscriptionWithUser> = {},
): SubscriptionWithUser {
	return {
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
		userEmail: "test@example.com",
		userPhone: "+15551234567",
		...overrides,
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

describe("listSubscriptions use case", () => {
	it("lists subscriptions without filters", async () => {
		const mockSubscriptions = [
			createMockSubscriptionWithUser({
				id: asMembershipSubscriptionId("sub-1"),
			}),
			createMockSubscriptionWithUser({
				id: asMembershipSubscriptionId("sub-2"),
			}),
		];

		const subscriptionRepository = createMockSubscriptionRepository();
		vi.mocked(subscriptionRepository.list).mockResolvedValue({
			subscriptions: mockSubscriptions,
			total: 2,
		});

		const listSubscriptions = createListSubscriptions({
			subscriptionRepository,
		});
		const result = await listSubscriptions({});

		expect(result.subscriptions).toHaveLength(2);
		expect(result.total).toBe(2);
		expect(subscriptionRepository.list).toHaveBeenCalledWith({
			filters: {
				status: undefined,
				tierId: undefined,
				search: undefined,
			},
			limit: undefined,
			offset: undefined,
		});
	});

	it("lists subscriptions with status filter", async () => {
		const subscriptionRepository = createMockSubscriptionRepository();
		vi.mocked(subscriptionRepository.list).mockResolvedValue({
			subscriptions: [],
			total: 0,
		});

		const listSubscriptions = createListSubscriptions({
			subscriptionRepository,
		});
		await listSubscriptions({ status: "active" });

		expect(subscriptionRepository.list).toHaveBeenCalledWith({
			filters: {
				status: "active",
				tierId: undefined,
				search: undefined,
			},
			limit: undefined,
			offset: undefined,
		});
	});

	it("lists subscriptions with tierId filter", async () => {
		const subscriptionRepository = createMockSubscriptionRepository();
		vi.mocked(subscriptionRepository.list).mockResolvedValue({
			subscriptions: [],
			total: 0,
		});

		const listSubscriptions = createListSubscriptions({
			subscriptionRepository,
		});
		await listSubscriptions({ tierId: asMembershipTierId("premium") });

		expect(subscriptionRepository.list).toHaveBeenCalledWith({
			filters: {
				status: undefined,
				tierId: asMembershipTierId("premium"),
				search: undefined,
			},
			limit: undefined,
			offset: undefined,
		});
	});

	it("lists subscriptions with search filter", async () => {
		const subscriptionRepository = createMockSubscriptionRepository();
		vi.mocked(subscriptionRepository.list).mockResolvedValue({
			subscriptions: [],
			total: 0,
		});

		const listSubscriptions = createListSubscriptions({
			subscriptionRepository,
		});
		await listSubscriptions({ search: "test@example" });

		expect(subscriptionRepository.list).toHaveBeenCalledWith({
			filters: {
				status: undefined,
				tierId: undefined,
				search: "test@example",
			},
			limit: undefined,
			offset: undefined,
		});
	});

	it("lists subscriptions with pagination", async () => {
		const subscriptionRepository = createMockSubscriptionRepository();
		vi.mocked(subscriptionRepository.list).mockResolvedValue({
			subscriptions: [],
			total: 100,
		});

		const listSubscriptions = createListSubscriptions({
			subscriptionRepository,
		});
		await listSubscriptions({ limit: 10, offset: 20 });

		expect(subscriptionRepository.list).toHaveBeenCalledWith({
			filters: {
				status: undefined,
				tierId: undefined,
				search: undefined,
			},
			limit: 10,
			offset: 20,
		});
	});

	it("lists subscriptions with all params", async () => {
		const subscriptionRepository = createMockSubscriptionRepository();
		vi.mocked(subscriptionRepository.list).mockResolvedValue({
			subscriptions: [],
			total: 0,
		});

		const listSubscriptions = createListSubscriptions({
			subscriptionRepository,
		});
		await listSubscriptions({
			status: "trialing",
			tierId: asMembershipTierId("standard"),
			search: "john",
			limit: 25,
			offset: 50,
		});

		expect(subscriptionRepository.list).toHaveBeenCalledWith({
			filters: {
				status: "trialing",
				tierId: asMembershipTierId("standard"),
				search: "john",
			},
			limit: 25,
			offset: 50,
		});
	});
});
