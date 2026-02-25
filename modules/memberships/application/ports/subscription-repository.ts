import type { NormalizedEmail } from "@/modules/kernel";
import type { UserId } from "@/modules/kernel/domain";
import type {
	InviteId,
	MembershipSubscription,
	MembershipSubscriptionId,
	MembershipTierId,
	StripeCustomerId,
	StripeSubscriptionId,
	SubscriptionStatus,
	SubscriptionWithUser,
} from "../../domain";

export interface CreateSubscriptionParams {
	id: MembershipSubscriptionId;
	userId: UserId;
	inviteId?: InviteId | undefined;
	stripeSubscriptionId: StripeSubscriptionId;
	stripeCustomerId: StripeCustomerId;
	stripeInvoiceId?: string | undefined;
	stripeInvoiceUrl?: string | undefined;
	status: SubscriptionStatus;
	tierId: MembershipTierId;
	currentPeriodStart?: Date | undefined;
	currentPeriodEnd?: Date | undefined;
	trialEnd?: Date | undefined;
}

export interface UpdateSubscriptionParams {
	status?: SubscriptionStatus | undefined;
	stripeInvoiceId?: string | undefined;
	stripeInvoiceUrl?: string | undefined;
	currentPeriodStart?: Date | undefined;
	currentPeriodEnd?: Date | undefined;
	trialEnd?: Date | undefined;
	canceledAt?: Date | undefined;
}

export interface SubscriptionListFilters {
	status?: SubscriptionStatus | undefined;
	tierId?: MembershipTierId | undefined;
	email?: string | undefined;
	phone?: string | undefined;
	search?: string | undefined;
}

export interface SubscriptionListParams {
	filters?: SubscriptionListFilters | undefined;
	limit?: number | undefined;
	offset?: number | undefined;
}

export interface SubscriptionListResult {
	subscriptions: SubscriptionWithUser[];
	total: number;
}

export type { SubscriptionWithUser } from "../../domain";

export interface SubscriptionRepository {
	create(params: CreateSubscriptionParams): Promise<MembershipSubscription>;
	getById(id: MembershipSubscriptionId): Promise<MembershipSubscription | null>;
	getByStripeSubscriptionId(
		stripeSubscriptionId: StripeSubscriptionId,
	): Promise<MembershipSubscription | null>;
	getByUserId(userId: UserId): Promise<MembershipSubscription | null>;
	getActiveByEmail(
		email: NormalizedEmail,
	): Promise<MembershipSubscription | null>;
	update(
		id: MembershipSubscriptionId,
		params: UpdateSubscriptionParams,
	): Promise<MembershipSubscription | null>;
	list(params?: SubscriptionListParams): Promise<SubscriptionListResult>;
}
