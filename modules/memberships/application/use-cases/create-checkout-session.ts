import type { Clock } from "@/modules/kernel/application/ports/clock";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type {
	InviteToken,
	MembershipTier,
	MembershipTierId,
	StripeCheckoutSessionId,
} from "../../domain";
import type { InviteRepository } from "../ports/invite-repository";
import type { StripeGateway } from "../ports/stripe-gateway";
import type { SubscriptionRepository } from "../ports/subscription-repository";
import { assertInviteCheckoutEligibility } from "../services/checkout-session/assert-invite-checkout-eligibility";
import { resolveCheckoutSessionDecision } from "../services/checkout-session/checkout-session-decision";
import {
	computeExpiresAtUnixSeconds,
	resolveCheckoutSessionExpiresInHours,
} from "../services/checkout-session/checkout-session-expiry-policy";
import {
	logCheckoutSessionStarted,
	logInviteValidated,
	logStripeSessionReused,
	logTierValidated,
} from "../services/checkout-session/checkout-session-logging";
import {
	createRequestScopedLogger,
	runWithCheckoutRequestContext,
} from "../services/checkout-session/checkout-session-request-context";
import { createAndPersistCheckoutSession } from "../services/checkout-session/create-and-persist-checkout-session";
import {
	getInviteForCheckout,
	getTierForCheckout,
} from "../services/checkout-session/resolve-checkout-context";

export namespace CreateCheckoutSession {
	export interface Params {
		token: InviteToken;
		tierId: MembershipTierId;
		requestId?: string | undefined;
	}

	export interface Result {
		sessionId: StripeCheckoutSessionId;
		checkoutUrl: string;
	}
}

export interface CreateCheckoutSessionDependencies {
	inviteRepository: InviteRepository;
	stripeGateway: StripeGateway;
	subscriptionRepository: SubscriptionRepository;
	clock: Clock;
	getTierById: (tierId: MembershipTierId) => Promise<MembershipTier | null>;
	baseUrl: string;
	checkoutSessionExpiresInHours?: number | undefined;
	logger?: Logger | undefined;
}

interface CheckoutSessionCoreDependencies {
	inviteRepository: InviteRepository;
	stripeGateway: StripeGateway;
	subscriptionRepository: SubscriptionRepository;
	clock: Clock;
	getTierById: (tierId: MembershipTierId) => Promise<MembershipTier | null>;
	baseUrl: string;
	checkoutSessionExpiresInHours: number;
}

function createCheckoutSessionExecutor(params: {
	dependencies: CheckoutSessionCoreDependencies;
	logger: Logger;
	requestId: string | undefined;
}): (
	input: CreateCheckoutSession.Params,
) => Promise<CreateCheckoutSession.Result> {
	const {
		inviteRepository,
		stripeGateway,
		subscriptionRepository,
		clock,
		getTierById,
		baseUrl,
		checkoutSessionExpiresInHours,
	} = params.dependencies;
	const requestLogger = createRequestScopedLogger(
		params.logger,
		params.requestId,
	);

	return async (input) => {
		const { token, tierId } = input;
		logCheckoutSessionStarted(requestLogger, tierId);

		const invite = await getInviteForCheckout({
			inviteRepository,
			token,
			now: clock.now(),
		});
		await assertInviteCheckoutEligibility({
			invite,
			subscriptionRepository,
			logger: requestLogger,
		});
		logInviteValidated(requestLogger, invite.id, tierId);

		const tier = await getTierForCheckout({ getTierById, tierId });
		logTierValidated(requestLogger, invite.id, tier, tierId);

		const checkoutSessionDecision = await resolveCheckoutSessionDecision({
			stripeGateway,
			invite,
			tierId,
			logger: requestLogger,
		});

		if (checkoutSessionDecision.type === "reuse") {
			logStripeSessionReused(
				requestLogger,
				invite.id,
				tierId,
				checkoutSessionDecision.result.sessionId,
			);
			return checkoutSessionDecision.result;
		}

		const expiresAtUnixSeconds = computeExpiresAtUnixSeconds({
			clock,
			checkoutSessionExpiresInHours,
		});
		return createAndPersistCheckoutSession({
			stripeGateway,
			inviteRepository,
			subscriptionRepository,
			invite,
			tier,
			token,
			tierId,
			baseUrl,
			decision: checkoutSessionDecision,
			expiresAtUnixSeconds,
			logger: requestLogger,
		});
	};
}

export function createCreateCheckoutSession(
	dependencies: CreateCheckoutSessionDependencies,
) {
	const {
		inviteRepository,
		stripeGateway,
		subscriptionRepository,
		clock,
		getTierById,
		baseUrl,
	} = dependencies;
	const checkoutSessionExpiresInHours = resolveCheckoutSessionExpiresInHours(
		dependencies.checkoutSessionExpiresInHours,
	);
	const logger =
		dependencies.logger ?? createLogger("memberships.create_checkout_session");

	return function createCheckoutSession(
		params: CreateCheckoutSession.Params,
	): Promise<CreateCheckoutSession.Result> {
		const { requestId } = params;
		const runCheckoutSession = createCheckoutSessionExecutor({
			dependencies: {
				inviteRepository,
				stripeGateway,
				subscriptionRepository,
				clock,
				getTierById,
				baseUrl,
				checkoutSessionExpiresInHours,
			},
			logger,
			requestId,
		});

		return runWithCheckoutRequestContext({
			clock,
			requestId,
			run: () => runCheckoutSession(params),
		});
	};
}
