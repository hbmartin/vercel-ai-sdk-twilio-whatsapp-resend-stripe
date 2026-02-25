import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { MembershipTier } from "@/modules/memberships/domain";
import {
	asMembershipTierId,
	asStripePriceId,
} from "@/modules/memberships/domain";

const { fetchInviteData } = vi.hoisted(() => ({
	fetchInviteData: vi.fn(),
}));

vi.mock("@/modules/branding/config/shared", () => ({
	brandHomepageUrl: null,
}));

vi.mock("@/app/invite/[token]/actions", () => ({
	fetchInviteData,
}));

vi.mock("@/app/invite/[token]/invite-page", () => ({
	InvitePage: ({
		inviteName,
		token,
	}: {
		inviteName: string | null;
		token: string;
	}) => (
		<div data-testid="invite-page">
			{inviteName ?? "no-name"}-{token}
		</div>
	),
}));

import { InviteClient } from "@/app/invite/[token]/invite-client";

const tiers: MembershipTier[] = [
	{
		id: asMembershipTierId("tier_standard"),
		name: "Standard",
		displayPrice: "$10",
		billingPeriod: "monthly",
		trialDays: 30,
		benefits: ["Community access"],
		stripePriceId: asStripePriceId("price_123"),
	},
];

describe("InviteClient", () => {
	it("renders the invite page after a successful load", async () => {
		fetchInviteData.mockResolvedValue({
			status: "success",
			inviteName: "Alex",
			tiers,
		});

		render(<InviteClient token="token-123" />);

		await waitFor(() => {
			expect(screen.getByTestId("invite-page").textContent).toContain(
				"Alex-token-123",
			);
		});
	});

	it("surfaces load failures instead of staying in loading state", async () => {
		fetchInviteData.mockRejectedValue({ message: "Network issue" });

		render(<InviteClient token="token-456" />);

		await waitFor(() => {
			expect(screen.getByText("Something Went Wrong")).toBeTruthy();
		});

		expect(
			screen.getByText("Unable to load invite. Please try again."),
		).toBeTruthy();
	});
});
