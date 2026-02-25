import type { NormalizedEmail } from "@/modules/kernel";
import type { UserId } from "@/modules/kernel/domain";
import type {
	InviteId,
	InviteStatus,
	InviteToken,
	MembershipInvite,
	MembershipInviteListItem,
	MembershipInviteWithToken,
	StripeCheckoutSessionId,
	StripeCustomerId,
} from "../../domain";

export interface CreateInviteParams {
	userId: UserId;
	expiresAt: Date;
	createdBy?: UserId | undefined;
	stripeCustomerId?: StripeCustomerId | undefined;
	trialDaysOverride?: number | undefined;
}

export interface InviteListFilters {
	status?: InviteStatus | undefined;
	email?: string | undefined;
	phone?: string | undefined;
	search?: string | undefined;
}

export interface InviteListParams {
	filters?: InviteListFilters | undefined;
	limit?: number | undefined;
	offset?: number | undefined;
}

export interface InviteListResult {
	invites: MembershipInviteListItem[];
	total: number;
}

export interface MarkInviteCompletedParams {
	inviteId: InviteId;
	completedAt: Date;
}

export interface UpdateInviteStripeSessionParams {
	inviteId: InviteId;
	stripeCheckoutSessionId: StripeCheckoutSessionId;
	stripeCustomerId?: StripeCustomerId | undefined;
	expectedPreviousSessionId?: StripeCheckoutSessionId | undefined;
}

export type UpdateInviteStripeSessionFailureReason =
	| "invite_not_found"
	| "checkout_session_already_set"
	| "expected_previous_session_mismatch";

export type UpdateInviteStripeSessionResult =
	| {
			outcome: "updated";
			stripeCustomerId: StripeCustomerId | null;
	  }
	| {
			outcome: "not_updated";
			reason: UpdateInviteStripeSessionFailureReason;
			existingStripeCheckoutSessionId: StripeCheckoutSessionId | null;
	  };

export interface InviteRepository {
	create(params: CreateInviteParams): Promise<MembershipInviteWithToken>;
	getById(id: InviteId): Promise<MembershipInvite | null>;
	getByToken(token: InviteToken): Promise<MembershipInviteWithToken | null>;
	getLatestByUserId(userId: UserId): Promise<MembershipInviteWithToken | null>;
	getByEmail(email: NormalizedEmail): Promise<MembershipInvite | null>;
	list(params?: InviteListParams): Promise<InviteListResult>;
	revoke(id: InviteId, revokedAt: Date): Promise<MembershipInvite | null>;
	markCompleted(
		params: MarkInviteCompletedParams,
	): Promise<MembershipInvite | null>;
	updateStripeSession(
		params: UpdateInviteStripeSessionParams,
	): Promise<UpdateInviteStripeSessionResult>;
	markExpired(id: InviteId): Promise<MembershipInvite | null>;
}
