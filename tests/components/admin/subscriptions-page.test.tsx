import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { listSubscriptions } from "@/app/admin/actions/subscriptions/subscriptions-actions";
import { SubscriptionsPage } from "@/components/admin/subscriptions/subscriptions-page";
import { asUserId } from "@/modules/kernel/domain";
import type { SubscriptionWithUser } from "@/modules/memberships/application/ports/subscription-repository";
import {
	asMembershipSubscriptionId,
	asMembershipTierId,
	asStripeCustomerId,
	asStripeSubscriptionId,
} from "@/modules/memberships/domain";

vi.mock("@/app/admin/actions/subscriptions/subscriptions-actions", () => ({
	listSubscriptions: vi.fn(),
}));

const mockedListSubscriptions = vi.mocked(listSubscriptions);

const createSubscription = (): SubscriptionWithUser => ({
	id: asMembershipSubscriptionId("subscription-1"),
	userId: asUserId("user-1"),
	inviteId: null,
	stripeSubscriptionId: asStripeSubscriptionId("sub_123"),
	stripeCustomerId: asStripeCustomerId("cus_123"),
	stripeInvoiceId: null,
	stripeInvoiceUrl: null,
	status: "active",
	tierId: asMembershipTierId("standard"),
	currentPeriodStart: new Date("2024-01-01T00:00:00.000Z"),
	currentPeriodEnd: new Date("2024-02-01T00:00:00.000Z"),
	trialEnd: null,
	canceledAt: null,
	createdAt: new Date("2024-01-01T00:00:00.000Z"),
	updatedAt: new Date("2024-01-02T00:00:00.000Z"),
	userEmail: "member@example.com",
	userPhone: "555-0100",
	userName: "Member Example",
});

describe("SubscriptionsPage", () => {
	it("renders subscriptions and totals on success", async () => {
		const subscription = createSubscription();
		mockedListSubscriptions.mockResolvedValueOnce({
			success: true,
			subscriptions: [subscription],
			total: 1,
		});

		render(<SubscriptionsPage />);

		expect(await screen.findByText(subscription.userEmail)).toBeTruthy();
		expect(screen.getByText(subscription.userPhone)).toBeTruthy();
		expect(screen.getByText(subscription.status)).toBeTruthy();
		expect(screen.getByText("Showing 1 of 1 subscriptions")).toBeTruthy();
		expect(mockedListSubscriptions).toHaveBeenCalledWith({});
	});

	it("shows a friendly error and resets data when listSubscriptions throws", async () => {
		const subscription = createSubscription();
		mockedListSubscriptions
			.mockResolvedValueOnce({
				success: true,
				subscriptions: [subscription],
				total: 1,
			})
			.mockRejectedValueOnce(new Error("Network error"));

		render(<SubscriptionsPage />);

		expect(await screen.findByText(subscription.userEmail)).toBeTruthy();

		fireEvent.change(screen.getByRole("combobox"), {
			target: { value: "canceled" },
		});

		await waitFor(() => {
			expect(mockedListSubscriptions).toHaveBeenCalledTimes(2);
		});

		expect(
			await screen.findByText(
				"Unable to load subscriptions right now. Please try again.",
			),
		).toBeTruthy();
		expect(screen.queryByText(subscription.userEmail)).toBeNull();
		expect(screen.getByText("Showing 0 of 0 subscriptions")).toBeTruthy();
	});
});
