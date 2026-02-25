import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { InvitePage } from "@/app/invite/[token]/invite-page";
import { asStripePriceId } from "@/modules/memberships/domain";

vi.mock("@/app/invite/[token]/actions", () => ({
	startCheckout: vi.fn(),
}));

describe("InvitePage", () => {
	it("shows checkout redirect errors passed through query params", () => {
		render(
			<InvitePage
				checkoutError="expired"
				inviteName="Member"
				tiers={[
					{
						id: "standard",
						name: "Standard",
						displayPrice: "$10",
						billingPeriod: "monthly",
						trialDays: 7,
						benefits: ["Priority support"],
						stripePriceId: asStripePriceId("price_test_123"),
					},
				]}
				token={"a".repeat(48)}
			/>,
		);

		expect(
			screen.getByText("This invite has expired. Please request a new invite."),
		).toBeTruthy();
	});

	it("shows a fallback message for unknown checkout redirect errors", () => {
		render(
			<InvitePage
				checkoutError="unexpected_checkout_error_code"
				inviteName="Member"
				tiers={[
					{
						id: "standard",
						name: "Standard",
						displayPrice: "$10",
						billingPeriod: "monthly",
						trialDays: 7,
						benefits: ["Priority support"],
						stripePriceId: asStripePriceId("price_test_123"),
					},
				]}
				token={"a".repeat(48)}
			/>,
		);

		expect(
			screen.getByText("We couldn't start checkout. Please try again."),
		).toBeTruthy();
	});

	it("does not render an error banner when no checkout error is provided", () => {
		render(
			<InvitePage
				inviteName="Member"
				tiers={[
					{
						id: "standard",
						name: "Standard",
						displayPrice: "$10",
						billingPeriod: "monthly",
						trialDays: 7,
						benefits: ["Priority support"],
						stripePriceId: asStripePriceId("price_test_123"),
					},
				]}
				token={"a".repeat(48)}
			/>,
		);

		expect(
			screen.queryByText("We couldn't start checkout. Please try again."),
		).toBeNull();
	});
});
