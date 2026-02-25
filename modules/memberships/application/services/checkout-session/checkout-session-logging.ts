import type { Logger } from "@/modules/kernel/observability";
import type {
	InviteId,
	MembershipTier,
	MembershipTierId,
	StripeCheckoutSessionId,
} from "../../../domain";

export function logCheckoutSessionStarted(
	logger: Logger,
	tierId: MembershipTierId,
): void {
	logger.info({
		event: "memberships.create_checkout_session.started",
		details: { tierId },
	});
}

export function logInviteValidated(
	logger: Logger,
	inviteId: InviteId,
	tierId: MembershipTierId,
): void {
	logger.info({
		event: "memberships.create_checkout_session.invite_validated",
		details: { inviteId, tierId },
	});
}

export function logTierValidated(
	logger: Logger,
	inviteId: InviteId,
	tier: MembershipTier,
	tierId: MembershipTierId,
): void {
	logger.info({
		event: "memberships.create_checkout_session.tier_validated",
		details: { inviteId, tierId, tierName: tier.name },
	});
}

export function logStripeSessionCreated(
	logger: Logger,
	inviteId: InviteId,
	tierId: MembershipTierId,
	sessionId: StripeCheckoutSessionId,
): void {
	logger.info({
		event: "memberships.create_checkout_session.stripe_session_created",
		details: { inviteId, tierId, sessionId },
	});
}

export function logStripeSessionReused(
	logger: Logger,
	inviteId: InviteId,
	tierId: MembershipTierId,
	sessionId: StripeCheckoutSessionId,
): void {
	logger.info({
		event: "memberships.create_checkout_session.stripe_session_reused",
		details: { inviteId, tierId, sessionId },
	});
}

export function logCheckoutSessionCompleted(params: {
	logger: Logger;
	inviteId: InviteId;
	tierId: MembershipTierId;
	sessionId: StripeCheckoutSessionId;
}): void {
	params.logger.info({
		event: "memberships.create_checkout_session.completed",
		details: {
			inviteId: params.inviteId,
			tierId: params.tierId,
			sessionId: params.sessionId,
		},
	});
}
