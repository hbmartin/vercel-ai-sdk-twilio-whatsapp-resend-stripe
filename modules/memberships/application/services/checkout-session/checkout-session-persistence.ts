import type { Logger } from "@/modules/kernel/observability";
import {
	InviteCheckoutSessionExistsError,
	type InviteId,
	InviteStripeSessionUpdateError,
	type StripeCheckoutSessionId,
	type StripeCustomerId,
} from "../../../domain";
import type { InviteRepository } from "../../ports/invite-repository";

interface UpdateInviteStripeSessionParams {
	inviteRepository: InviteRepository;
	inviteId: InviteId;
	stripeCheckoutSessionId: StripeCheckoutSessionId;
	stripeCustomerId?: StripeCustomerId | undefined;
	expectedPreviousSessionId?: StripeCheckoutSessionId | undefined;
	logger: Logger;
}

function diagnoseStripeSessionUpdateFailure(params: {
	inviteId: InviteId;
	stripeCheckoutSessionId: StripeCheckoutSessionId;
	stripeCustomerId?: StripeCustomerId | undefined;
	updateResult: Awaited<ReturnType<InviteRepository["updateStripeSession"]>>;
	logger: Logger;
}): never {
	const {
		inviteId,
		stripeCheckoutSessionId,
		stripeCustomerId,
		updateResult,
		logger,
	} = params;

	logger.warn({
		event:
			"memberships.create_checkout_session.persisting_stripe_session_not_updated",
		details: { inviteId, stripeCheckoutSessionId, stripeCustomerId },
	});

	if (
		updateResult.outcome === "not_updated" &&
		updateResult.existingStripeCheckoutSessionId
	) {
		logger.warn({
			event:
				"memberships.create_checkout_session.persisting_stripe_session_conflict",
			details: {
				inviteId,
				requestedStripeCheckoutSessionId: stripeCheckoutSessionId,
				existingStripeCheckoutSessionId:
					updateResult.existingStripeCheckoutSessionId,
				stripeCustomerId,
				reason: updateResult.reason,
			},
		});
		throw new InviteCheckoutSessionExistsError({
			inviteId,
			stripeCheckoutSessionId: updateResult.existingStripeCheckoutSessionId,
		});
	}

	logger.error({
		event:
			"memberships.create_checkout_session.persisting_stripe_session_inconsistent",
		details: {
			inviteId,
			stripeCheckoutSessionId,
			stripeCustomerId,
			reason:
				updateResult.outcome === "not_updated"
					? updateResult.reason
					: "unexpected_update_outcome",
		},
	});

	throw new InviteStripeSessionUpdateError({
		inviteId,
		stripeCheckoutSessionId,
		stripeCustomerId,
	});
}

export async function updateInviteStripeSession(
	params: UpdateInviteStripeSessionParams,
): Promise<void> {
	const {
		inviteId,
		stripeCheckoutSessionId,
		stripeCustomerId,
		expectedPreviousSessionId,
		logger,
	} = params;

	logger.info({
		event:
			"memberships.create_checkout_session.persisting_stripe_session_started",
		details: {
			inviteId,
			stripeCheckoutSessionId,
			stripeCustomerId,
			expectedPreviousSessionId,
		},
	});

	const updateResult = await params.inviteRepository.updateStripeSession({
		inviteId,
		stripeCheckoutSessionId,
		stripeCustomerId,
		expectedPreviousSessionId,
	});
	if (updateResult.outcome === "updated") {
		logger.info({
			event:
				"memberships.create_checkout_session.persisting_stripe_session_succeeded",
			details: {
				inviteId,
				stripeCheckoutSessionId,
				stripeCustomerId: stripeCustomerId ?? updateResult.stripeCustomerId,
			},
		});
		return;
	}

	diagnoseStripeSessionUpdateFailure({
		inviteId,
		stripeCheckoutSessionId,
		stripeCustomerId,
		updateResult,
		logger,
	});
}
