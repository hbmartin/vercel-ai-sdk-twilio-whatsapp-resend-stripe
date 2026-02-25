import type { Logger } from "@/modules/kernel/observability";
import {
	InviteCheckoutSessionExistsError,
	type InviteId,
	type MembershipInviteWithToken,
	type MembershipTierId,
	type StripeCheckoutSessionId,
	StripeCheckoutSessionUrlMissingError,
} from "../../../domain";
import type {
	StripeCheckoutSession,
	StripeGateway,
} from "../../ports/stripe-gateway";

export type CheckoutSessionDecision =
	| {
			type: "reuse";
			result: {
				sessionId: StripeCheckoutSessionId;
				checkoutUrl: string;
			};
	  }
	| {
			type: "create";
			previousSessionId?: StripeCheckoutSessionId | undefined;
			sessionToExpireId?: StripeCheckoutSessionId | undefined;
	  };

function resolveOpenSessionDecision(params: {
	tierId: MembershipTierId;
	invite: MembershipInviteWithToken;
	session: StripeCheckoutSession;
	inviteId: InviteId;
	logger: Logger;
}): CheckoutSessionDecision {
	const { tierId, invite, session, inviteId, logger } = params;
	if (session.metadata.tierId !== tierId) {
		logger.info({
			event:
				"memberships.create_checkout_session.existing_open_session_tier_mismatch",
			details: {
				inviteId,
				tierId,
				existingTierId: session.metadata.tierId,
				previousSessionId: session.id,
			},
		});

		return {
			type: "create",
			previousSessionId: session.id,
			sessionToExpireId: session.id,
		};
	}

	if (session.metadata.inviteToken !== invite.token) {
		logger.info({
			event:
				"memberships.create_checkout_session.existing_open_session_invite_mismatch",
			details: {
				inviteId,
				tierId,
				expectedInviteToken: invite.token,
				existingInviteToken: session.metadata.inviteToken,
				previousSessionId: session.id,
			},
		});
		return {
			type: "create",
			previousSessionId: session.id,
			sessionToExpireId: session.id,
		};
	}

	if (
		invite.stripeCustomerId &&
		session.customerId !== invite.stripeCustomerId
	) {
		logger.info({
			event:
				"memberships.create_checkout_session.existing_open_session_customer_mismatch",
			details: {
				inviteId,
				tierId,
				expectedCustomerId: invite.stripeCustomerId,
				existingCustomerId: session.customerId,
				previousSessionId: session.id,
			},
		});
		return {
			type: "create",
			previousSessionId: session.id,
			sessionToExpireId: session.id,
		};
	}

	if (!session.url) {
		throw new StripeCheckoutSessionUrlMissingError(session.id);
	}
	logger.info({
		event: "memberships.create_checkout_session.existing_open_session_reused",
		details: {
			inviteId,
			tierId,
			sessionId: session.id,
		},
	});
	return {
		type: "reuse",
		result: {
			sessionId: session.id,
			checkoutUrl: session.url,
		},
	};
}

export async function resolveCheckoutSessionDecision(params: {
	stripeGateway: StripeGateway;
	invite: MembershipInviteWithToken;
	tierId: MembershipTierId;
	logger: Logger;
}): Promise<CheckoutSessionDecision> {
	params.logger.info({
		event: "memberships.create_checkout_session.session_decision_started",
		details: {
			inviteId: params.invite.id,
			tierId: params.tierId,
			existingSessionId: params.invite.stripeCheckoutSessionId,
		},
	});

	if (!params.invite.stripeCheckoutSessionId) {
		params.logger.info({
			event: "memberships.create_checkout_session.no_existing_session",
			details: {
				inviteId: params.invite.id,
				tierId: params.tierId,
			},
		});
		return { type: "create" };
	}

	params.logger.info({
		event: "memberships.create_checkout_session.loading_existing_session",
		details: {
			inviteId: params.invite.id,
			tierId: params.tierId,
			sessionId: params.invite.stripeCheckoutSessionId,
		},
	});

	const existingSession = await params.stripeGateway.getCheckoutSession(
		params.invite.stripeCheckoutSessionId,
	);

	if (!existingSession || existingSession.status === "expired") {
		params.logger.info({
			event: "memberships.create_checkout_session.existing_session_unusable",
			details: {
				inviteId: params.invite.id,
				tierId: params.tierId,
				previousSessionId: params.invite.stripeCheckoutSessionId,
				sessionFound: existingSession !== null,
				status: existingSession?.status,
			},
		});
		return {
			type: "create",
			previousSessionId: params.invite.stripeCheckoutSessionId,
		};
	}

	if (existingSession.status === "open") {
		return resolveOpenSessionDecision({
			tierId: params.tierId,
			invite: params.invite,
			session: existingSession,
			inviteId: params.invite.id,
			logger: params.logger,
		});
	}

	params.logger.warn({
		event:
			"memberships.create_checkout_session.existing_session_already_finalized",
		details: {
			inviteId: params.invite.id,
			tierId: params.tierId,
			sessionId: params.invite.stripeCheckoutSessionId,
			status: existingSession.status,
		},
	});

	throw new InviteCheckoutSessionExistsError({
		inviteId: params.invite.id,
		stripeCheckoutSessionId: params.invite.stripeCheckoutSessionId,
	});
}
