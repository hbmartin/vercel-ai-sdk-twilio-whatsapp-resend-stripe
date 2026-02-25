import type { Logger } from "@/modules/kernel/observability";
import type {
	InviteToken,
	MembershipInviteWithToken,
	MembershipTier,
	MembershipTierId,
	StripeCheckoutSessionId,
	StripeCustomerId,
	StripeIdempotencyKey,
} from "../../../domain";
import { resolveEffectiveTrialDays } from "../../../domain";
import type { InviteRepository } from "../../ports/invite-repository";
import type { StripeGateway } from "../../ports/stripe-gateway";
import type { SubscriptionRepository } from "../../ports/subscription-repository";
import { deriveCheckoutIdempotencyKey } from "../../stripe-idempotency-key";
import {
	deriveCheckoutUrls,
	resolveCheckoutUrl,
} from "../../use-cases/create-checkout-session-url-resolver";
import type { CheckoutSessionDecision } from "./checkout-session-decision";
import {
	logCheckoutSessionCompleted,
	logStripeSessionCreated,
} from "./checkout-session-logging";
import { updateInviteStripeSession } from "./checkout-session-persistence";

interface CreateAndPersistCheckoutSessionParams {
	stripeGateway: StripeGateway;
	inviteRepository: InviteRepository;
	subscriptionRepository?: SubscriptionRepository | undefined;
	invite: MembershipInviteWithToken;
	tier: MembershipTier;
	token: InviteToken;
	tierId: MembershipTierId;
	baseUrl: string;
	decision: Extract<CheckoutSessionDecision, { type: "create" }>;
	expiresAtUnixSeconds: number;
	logger: Logger;
}

export interface CheckoutSessionCreationResult {
	sessionId: StripeCheckoutSessionId;
	checkoutUrl: string;
}

type CreatedStripeCheckoutSession = Awaited<
	ReturnType<StripeGateway["createCheckoutSession"]>
>;

function createStripeCheckoutSession(params: {
	stripeGateway: StripeGateway;
	invite: MembershipInviteWithToken;
	tier: MembershipTier;
	token: InviteToken;
	tierId: MembershipTierId;
	successUrl: string;
	cancelUrl: string;
	existingCustomerId?: StripeCustomerId | undefined;
	idempotencyKey: StripeIdempotencyKey;
	expiresAtUnixSeconds: number;
}): Promise<CreatedStripeCheckoutSession> {
	return params.stripeGateway.createCheckoutSession({
		customerEmail: params.invite.email,
		customerName: params.invite.name,
		customerPhone: params.invite.phone,
		stripePriceId: params.tier.stripePriceId,
		trialDays: resolveEffectiveTrialDays(params.invite, params.tier.trialDays),
		successUrl: params.successUrl,
		cancelUrl: params.cancelUrl,
		inviteId: params.invite.id,
		metadata: {
			inviteToken: params.token,
			tierId: params.tierId,
		},
		existingCustomerId: params.existingCustomerId,
		idempotencyKey: params.idempotencyKey,
		expiresAtUnixSeconds: params.expiresAtUnixSeconds,
	});
}

async function resolveExistingCustomerId(params: {
	invite: MembershipInviteWithToken;
	subscriptionRepository?: SubscriptionRepository | undefined;
	logger: Logger;
}): Promise<StripeCustomerId | undefined> {
	if (params.invite.stripeCustomerId) {
		return params.invite.stripeCustomerId;
	}

	if (!params.subscriptionRepository) {
		return undefined;
	}

	const existingSubscription = await params.subscriptionRepository.getByUserId(
		params.invite.userId,
	);
	if (!existingSubscription) {
		return undefined;
	}

	params.logger.info({
		event:
			"memberships.create_checkout_session.reusing_subscription_customer_id",
		details: {
			inviteId: params.invite.id,
			userId: params.invite.userId,
			stripeCustomerId: existingSubscription.stripeCustomerId,
		},
	});
	return existingSubscription.stripeCustomerId;
}

async function expireSupersededOpenSession(params: {
	stripeGateway: StripeGateway;
	decision: Extract<CheckoutSessionDecision, { type: "create" }>;
	inviteId: MembershipInviteWithToken["id"];
	tierId: MembershipTierId;
	logger: Logger;
}): Promise<void> {
	const sessionId = params.decision.sessionToExpireId;
	if (!sessionId) {
		return;
	}

	params.logger.info({
		event:
			"memberships.create_checkout_session.expiring_superseded_open_session_started",
		details: {
			inviteId: params.inviteId,
			tierId: params.tierId,
			sessionId,
		},
	});
	const expireResult =
		await params.stripeGateway.expireCheckoutSession(sessionId);
	params.logger.info({
		event:
			"memberships.create_checkout_session.expiring_superseded_open_session_completed",
		details: {
			inviteId: params.inviteId,
			tierId: params.tierId,
			sessionId,
			outcome: expireResult,
		},
	});
}

export async function createAndPersistCheckoutSession(
	params: CreateAndPersistCheckoutSessionParams,
): Promise<CheckoutSessionCreationResult> {
	const idempotencyKey = deriveCheckoutIdempotencyKey({
		inviteId: params.invite.id,
		tierId: params.tierId,
		previousSessionId: params.decision.previousSessionId,
	});

	params.logger.info({
		event: "memberships.create_checkout_session.creating_stripe_session",
		details: {
			inviteId: params.invite.id,
			tierId: params.tierId,
			idempotencyKey,
			previousSessionId: params.decision.previousSessionId,
		},
	});
	await expireSupersededOpenSession({
		stripeGateway: params.stripeGateway,
		decision: params.decision,
		inviteId: params.invite.id,
		tierId: params.tierId,
		logger: params.logger,
	});

	const existingCustomerId = await resolveExistingCustomerId({
		invite: params.invite,
		subscriptionRepository: params.subscriptionRepository,
		logger: params.logger,
	});

	const checkoutResult = await createStripeCheckoutSession({
		...deriveCheckoutUrls({
			baseUrl: params.baseUrl,
			inviteToken: params.token,
		}),
		stripeGateway: params.stripeGateway,
		invite: params.invite,
		tier: params.tier,
		token: params.token,
		tierId: params.tierId,
		existingCustomerId,
		idempotencyKey,
		expiresAtUnixSeconds: params.expiresAtUnixSeconds,
	});

	logStripeSessionCreated(
		params.logger,
		params.invite.id,
		params.tierId,
		checkoutResult.id,
	);

	await updateInviteStripeSession({
		inviteRepository: params.inviteRepository,
		inviteId: params.invite.id,
		stripeCheckoutSessionId: checkoutResult.id,
		stripeCustomerId: checkoutResult.customerId ?? undefined,
		expectedPreviousSessionId: params.decision.previousSessionId,
		logger: params.logger,
	});

	logCheckoutSessionCompleted({
		logger: params.logger,
		inviteId: params.invite.id,
		tierId: params.tierId,
		sessionId: checkoutResult.id,
	});

	const checkoutUrl = resolveCheckoutUrl({
		sessionId: checkoutResult.id,
		url: checkoutResult.url,
	});

	return {
		sessionId: checkoutResult.id,
		checkoutUrl,
	};
}
