import type { SubscriptionStatus } from "@/modules/memberships/domain";
import type { InviteWithDisplayToken } from "./invites-types";

interface ResolvedInviteStatus {
	label: string;
	className: string;
}

const SUBSCRIPTION_STATUS_COLORS: Record<SubscriptionStatus, string> = {
	trialing: "bg-blue-500/20 text-blue-400",
	active: "bg-green-500/20 text-green-400",
	past_due: "bg-yellow-500/20 text-yellow-400",
	canceled: "bg-gray-500/20 text-gray-400",
	unpaid: "bg-red-500/20 text-red-400",
	incomplete: "bg-orange-500/20 text-orange-400",
	incomplete_expired: "bg-gray-500/20 text-gray-400",
	paused: "bg-purple-500/20 text-purple-400",
};

const INVITE_STATUS_COLORS: Record<InviteWithDisplayToken["status"], string> = {
	pre_payment: "bg-yellow-500/20 text-yellow-400",
	payment_link_sending: "bg-orange-500/20 text-orange-400",
	payment_link_sent: "bg-amber-500/20 text-amber-400",
	active: "bg-green-500/20 text-green-400",
	expired: "bg-gray-500/20 text-gray-400",
	revoked: "bg-red-500/20 text-red-400",
};

export function resolveInviteDisplayStatus(
	invite: Pick<
		InviteWithDisplayToken,
		"status" | "hasCompletedOnboarding" | "latestSubscriptionStatus"
	>,
): ResolvedInviteStatus {
	if (invite.status !== "active") {
		return {
			label: invite.status,
			className: INVITE_STATUS_COLORS[invite.status],
		};
	}

	if (invite.latestSubscriptionStatus) {
		return {
			label: invite.latestSubscriptionStatus,
			className: SUBSCRIPTION_STATUS_COLORS[invite.latestSubscriptionStatus],
		};
	}

	if (invite.hasCompletedOnboarding) {
		return {
			label: "onboarding_complete",
			className: "bg-teal-500/20 text-teal-400",
		};
	}

	return {
		label: "onboarding_incomplete",
		className: "bg-slate-500/20 text-slate-400",
	};
}
