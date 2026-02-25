import type { UserId } from "@/modules/kernel/domain";
import type {
	InviteId,
	MembershipSubscriptionId,
	MembershipTierId,
	StripeCustomerId,
	StripeSubscriptionId,
} from "./ids";

export const SUBSCRIPTION_STATUSES = [
	"trialing",
	"active",
	"past_due",
	"paused",
	"canceled",
	"unpaid",
	"incomplete",
	"incomplete_expired",
] as const;

export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export interface MembershipSubscription {
	id: MembershipSubscriptionId;
	userId: UserId;
	inviteId: InviteId | null;
	stripeSubscriptionId: StripeSubscriptionId;
	stripeCustomerId: StripeCustomerId;
	stripeInvoiceId: string | null;
	stripeInvoiceUrl: string | null;
	status: SubscriptionStatus;
	tierId: MembershipTierId;
	currentPeriodStart: Date | null;
	currentPeriodEnd: Date | null;
	trialEnd: Date | null;
	canceledAt: Date | null;
	createdAt: Date;
	updatedAt: Date;
}

export function isSubscriptionActive(
	subscription: MembershipSubscription,
): boolean {
	return subscription.status === "active" || subscription.status === "trialing";
}

export interface SubscriptionWithUser extends MembershipSubscription {
	userEmail: string;
	userPhone: string;
	userName?: string | undefined;
}
