import type { NormalizedEmail } from "@/modules/kernel";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import type { E164PhoneNumber, UserId } from "@/modules/kernel/domain";
import {
	type asInviteToken,
	asMembershipSubscriptionId,
	InviteCheckoutSessionMismatchError,
	InvitedUserNotFoundError,
	InviteExpiredError,
	type InviteId,
	InviteNotFoundError,
	InviteRevokedError,
	isInviteCompleted,
	isInviteExpired,
	isInviteRevoked,
	type MembershipInviteWithToken,
	type MembershipSubscription,
	type MembershipTierId,
	type StripeCheckoutSessionId,
	type StripeCustomerId,
	type StripeSubscriptionId,
} from "../../../domain";
import type { MembershipTransactionContext } from "../../ports/membership-transaction-runner";
import type {
	StripeCheckoutSession,
	StripeSubscription,
} from "../../ports/stripe-gateway";
import { resolveInviteEmail } from "../../use-cases/process-checkout-completed-invite-email";
import { resolveCustomerPhone } from "./checkout-completed-session";
import type {
	CheckoutContext,
	TransactionResult,
} from "./checkout-completed-types";

interface InviteTransactionReady {
	status: "ready";
	invite: MembershipInviteWithToken;
}

interface InviteTransactionAlreadyProcessed {
	status: "already_processed";
}

type InviteTransactionResult =
	| InviteTransactionReady
	| InviteTransactionAlreadyProcessed;

async function fetchInviteForTransaction(params: {
	context: MembershipTransactionContext;
	logger: CheckoutContext["logger"];
	token: ReturnType<typeof asInviteToken>;
	sessionId: StripeCheckoutSessionId;
	inviteToken: string;
	now: Date;
}): Promise<InviteTransactionResult> {
	const invite = await params.context.inviteRepository.getByToken(params.token);
	if (!invite) {
		throw new InviteNotFoundError(params.token);
	}

	if (isInviteCompleted(invite)) {
		params.logger.info({
			event: "memberships.process_checkout.invite_already_completed",
			details: { inviteToken: params.inviteToken, sessionId: params.sessionId },
		});
		return { status: "already_processed" };
	}

	if (isInviteRevoked(invite)) {
		params.logger.warn({
			event: "memberships.process_checkout.invite_revoked",
			details: {
				inviteId: invite.id,
				inviteToken: params.inviteToken,
				sessionId: params.sessionId,
				revokedAt: invite.revokedAt,
				status: invite.status,
			},
		});
		throw new InviteRevokedError(params.token);
	}

	if (isInviteExpired(invite, params.now)) {
		params.logger.warn({
			event: "memberships.process_checkout.invite_expired",
			details: {
				inviteId: invite.id,
				inviteToken: params.inviteToken,
				sessionId: params.sessionId,
				expiresAt: invite.expiresAt,
				now: params.now,
				status: invite.status,
			},
		});
		throw new InviteExpiredError(params.token);
	}

	if (invite.stripeCheckoutSessionId !== params.sessionId) {
		params.logger.warn({
			event: "memberships.process_checkout.invite_checkout_session_mismatch",
			details: {
				inviteId: invite.id,
				inviteToken: params.inviteToken,
				expectedSessionId: invite.stripeCheckoutSessionId,
				actualSessionId: params.sessionId,
			},
		});

		// Null session ID on the invite means it was never persisted — most likely a
		// race where the webhook arrived before the invite row was stamped with the
		// checkout session. The webhook is already signature-verified and the invite
		// token in Stripe metadata matched, so this is safe to reconcile.
		if (invite.stripeCheckoutSessionId === null) {
			params.logger.info({
				event:
					"memberships.process_checkout.invite_checkout_session_null_reconciled",
				details: {
					inviteId: invite.id,
					inviteToken: params.inviteToken,
					actualSessionId: params.sessionId,
				},
			});
			return { status: "ready", invite };
		}

		// Concrete mismatch: the invite is linked to a different non-null session.
		// This happens when a checkout session was replaced (e.g. user abandoned and
		// restarted) and a delayed/retried webhook from the old session arrives. Reject
		// it to prevent a stale session from activating the membership.
		throw new InviteCheckoutSessionMismatchError({
			inviteId: invite.id,
			expectedSessionId: invite.stripeCheckoutSessionId,
			actualSessionId: params.sessionId,
		});
	}

	return { status: "ready", invite };
}

function createMembershipSubscription(params: {
	subscriptionRepository: MembershipTransactionContext["subscriptionRepository"];
	idGenerator: IdGenerator;
	userId: UserId;
	inviteId: InviteId;
	stripeSubscriptionId: StripeSubscriptionId;
	stripeCustomerId: StripeCustomerId;
	stripeSubscription: StripeSubscription;
	invoiceUrl: string | null;
	tierId: MembershipTierId;
}): Promise<MembershipSubscription> {
	const subscriptionId = asMembershipSubscriptionId(
		params.idGenerator.generate(),
	);
	return params.subscriptionRepository.create({
		id: subscriptionId,
		userId: params.userId,
		inviteId: params.inviteId,
		stripeSubscriptionId: params.stripeSubscriptionId,
		stripeCustomerId: params.stripeCustomerId,
		stripeInvoiceId: params.stripeSubscription.latestInvoiceId ?? undefined,
		stripeInvoiceUrl: params.invoiceUrl ?? undefined,
		status: params.stripeSubscription.status,
		tierId: params.tierId,
		currentPeriodStart: params.stripeSubscription.currentPeriodStart,
		currentPeriodEnd: params.stripeSubscription.currentPeriodEnd,
		trialEnd: params.stripeSubscription.trialEnd ?? undefined,
	});
}

async function markInviteCompleted(params: {
	inviteRepository: MembershipTransactionContext["inviteRepository"];
	inviteId: InviteId;
	completedAt: Date;
}): Promise<void> {
	await params.inviteRepository.markCompleted({
		inviteId: params.inviteId,
		completedAt: params.completedAt,
	});
}

async function markUserActive(params: {
	userRepository: MembershipTransactionContext["userRepository"];
	userId: UserId;
}): Promise<void> {
	const updateResult = await params.userRepository.update({
		id: params.userId,
		status: "active",
	});
	if (updateResult.outcome === "not_found") {
		throw new InvitedUserNotFoundError(params.userId);
	}
}

export interface CheckoutTransactionParams {
	ctx: CheckoutContext;
	session: StripeCheckoutSession;
	token: ReturnType<typeof asInviteToken>;
	tierId: MembershipTierId;
	stripeSubscriptionId: StripeSubscriptionId;
	stripeCustomerId: StripeCustomerId;
	stripeSubscription: StripeSubscription;
	invoiceUrl: string | null;
	sessionId: StripeCheckoutSessionId;
	inviteToken: string;
}

export function createCheckoutTransaction(
	params: CheckoutTransactionParams,
): (context: MembershipTransactionContext) => Promise<TransactionResult> {
	return async (context) => {
		const inviteResult = await fetchInviteForTransaction({
			context,
			logger: params.ctx.logger,
			token: params.token,
			sessionId: params.sessionId,
			inviteToken: params.inviteToken,
			now: params.ctx.clock.now(),
		});

		if (inviteResult.status === "already_processed") {
			return { status: "already_processed" };
		}

		const invite = inviteResult.invite;
		const normalizedEmail: NormalizedEmail = resolveInviteEmail(
			params.session,
			invite,
		);
		const customerPhone: E164PhoneNumber = resolveCustomerPhone({
			session: params.session,
			invite,
			logger: params.ctx.logger,
		});

		const subscription = await createMembershipSubscription({
			subscriptionRepository: context.subscriptionRepository,
			idGenerator: params.ctx.idGenerator,
			userId: invite.userId,
			inviteId: invite.id,
			stripeSubscriptionId: params.stripeSubscriptionId,
			stripeCustomerId: params.stripeCustomerId,
			stripeSubscription: params.stripeSubscription,
			invoiceUrl: params.invoiceUrl,
			tierId: params.tierId,
		});

		await markInviteCompleted({
			inviteRepository: context.inviteRepository,
			inviteId: invite.id,
			completedAt: params.ctx.clock.now(),
		});
		await markUserActive({
			userRepository: context.userRepository,
			userId: invite.userId,
		});

		return {
			status: "completed",
			userId: invite.userId,
			subscriptionId: subscription.id,
			email: normalizedEmail,
			name: invite.name,
			phone: customerPhone,
			tierId: params.tierId,
		};
	};
}
