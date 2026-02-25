import type { NormalizedEmail } from "@/modules/kernel";
import {
	type E164PhoneNumber,
	isPendingPaymentUserStatus,
	type UserId,
	type UserName,
	type UserStatus,
} from "@/modules/kernel/domain";
import type { ExternalRef, ExternalServiceId } from "@/modules/users";
import {
	InviteAlreadyUsedError,
	InviteExpiredError,
	InviteRevokedError,
} from "./errors";
import type {
	InviteId,
	InviteToken,
	StripeCheckoutSessionId,
	StripeCustomerId,
} from "./ids";
import type { SubscriptionStatus } from "./subscription";

export type InviteStatus = UserStatus;

export interface MembershipInvite {
	id: InviteId;
	userId: UserId;
	email: NormalizedEmail;
	name: UserName;
	phone: E164PhoneNumber;
	status: InviteStatus;
	stripeCustomerId: StripeCustomerId | null;
	stripeCheckoutSessionId: StripeCheckoutSessionId | null;
	trialDaysOverride: number | null;
	expiresAt: Date | null;
	completedAt: Date | null;
	revokedAt: Date | null;
	createdAt: Date;
	createdBy: UserId | null;
}

export interface MembershipInviteWithToken extends MembershipInvite {
	token: InviteToken;
}

export interface MembershipInviteListItem extends MembershipInvite {
	hasCompletedOnboarding: boolean;
	latestSubscriptionStatus: SubscriptionStatus | null;
}

export function isInvitePending(invite: MembershipInvite): boolean {
	return isPendingPaymentUserStatus(invite.status);
}

export function isInviteExpired(invite: MembershipInvite, now: Date): boolean {
	if (invite.status === "expired") {
		return true;
	}
	if (invite.expiresAt && now > invite.expiresAt) {
		return true;
	}
	return false;
}

export function isInviteRevoked(invite: MembershipInvite): boolean {
	return invite.status === "revoked" || invite.revokedAt !== null;
}

export function isInviteCompleted(invite: MembershipInvite): boolean {
	return invite.status === "active" || invite.completedAt !== null;
}

export function resolveEffectiveTrialDays(
	invite: { trialDaysOverride: number | null },
	tierTrialDays: number,
): number {
	return invite.trialDaysOverride ?? tierTrialDays;
}

export function assertCanUseInvite(
	invite: MembershipInvite,
	token: InviteToken,
	now: Date,
): void {
	if (isInviteRevoked(invite)) {
		throw new InviteRevokedError(token);
	}
	if (isInviteCompleted(invite)) {
		throw new InviteAlreadyUsedError(token);
	}
	if (isInviteExpired(invite, now)) {
		throw new InviteExpiredError(token);
	}
}

export type SendPaymentLinkResult =
	| { status: "success"; url: string }
	| { status: "failure"; error?: string };

export type NotifyExternalInviteStatusResult =
	| { outcome: "synced" }
	| { outcome: "skipped" }
	| { outcome: "failed"; error: string };

export type NotifyExternalInviteStatus = (params: {
	externalRef: ExternalRef;
	externalSource: ExternalServiceId;
}) => Promise<NotifyExternalInviteStatusResult>;
