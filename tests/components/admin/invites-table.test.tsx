import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { InvitesTable } from "@/components/admin/invites/invites-table";
import type { InviteWithDisplayToken } from "@/components/admin/invites/invites-types";
import { asUserId } from "@/modules/kernel/domain";
import { asInviteId, asInviteToken } from "@/modules/memberships/domain";

function createInvite(
	overrides: Partial<InviteWithDisplayToken> = {},
): InviteWithDisplayToken {
	return {
		id: asInviteId("invite-1"),
		userId: asUserId("user-1"),
		email: "invitee@example.com",
		name: "Invitee",
		phone: "+15555550123",
		status: "pre_payment",
		stripeCustomerId: null,
		stripeCheckoutSessionId: null,
		trialDaysOverride: null,
		expiresAt: new Date("2026-01-01T00:00:00.000Z"),
		completedAt: null,
		revokedAt: null,
		createdAt: new Date("2025-01-01T00:00:00.000Z"),
		createdBy: asUserId("admin-1"),
		token: asInviteToken(`token_${"a".repeat(32)}`),
		...overrides,
	};
}

describe("InvitesTable", () => {
	const defaultProps = {
		canWriteInvites: true,
		isPending: false,
		expandedInviteId: undefined,
		inviteDetail: {},
		onCopyLink: vi.fn(),
		onRevoke: vi.fn(),
		onToggle: vi.fn(),
		onHover: vi.fn(),
	};

	it("renders payment_link_sending status color", () => {
		const invite = createInvite({ status: "payment_link_sending" });

		render(<InvitesTable {...defaultProps} invites={[invite]} />);

		const statusBadge = screen.getByText("payment_link_sending");
		expect(statusBadge.className).toContain("bg-orange-500/20");
		expect(statusBadge.className).toContain("text-orange-400");
	});

	it("shows pending actions for payment_link_sending", () => {
		const invite = createInvite({ status: "payment_link_sending" });

		render(<InvitesTable {...defaultProps} invites={[invite]} />);

		expect(screen.getByTitle("Copy invite link")).toBeTruthy();
		expect(screen.getByTitle("Revoke invite")).toBeTruthy();
	});

	it("invokes callbacks for payment_link_sending actions", () => {
		const onCopyLink = vi.fn();
		const onRevoke = vi.fn();
		const invite = createInvite({ status: "payment_link_sending" });

		render(
			<InvitesTable
				{...defaultProps}
				invites={[invite]}
				onCopyLink={onCopyLink}
				onRevoke={onRevoke}
			/>,
		);

		fireEvent.click(screen.getByTitle("Copy invite link"));
		fireEvent.click(screen.getByTitle("Revoke invite"));

		expect(onCopyLink).toHaveBeenCalledWith(invite.token);
		expect(onRevoke).toHaveBeenCalledWith(invite.id);
	});
});
