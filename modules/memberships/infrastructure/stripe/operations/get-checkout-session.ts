import type {
	StripeCheckoutSession,
	StripeGateway,
} from "../../../application/ports/stripe-gateway";
import {
	asStripeCheckoutSessionId,
	asStripeCustomerId,
	asStripeSubscriptionId,
	type StripeCheckoutSessionId,
	type StripeCustomerId,
	type StripeSubscriptionId,
} from "../../../domain";
import {
	resolveStripeLookupFailure,
	type StripeLookupFailure,
} from "../errors/stripe-error-bridge";
import {
	getDurationMs,
	logLookupFailed,
	logLookupNotFound,
	logLookupSucceededWithDuration,
} from "../telemetry/stripe-telemetry";
import type { StripeOperationContext } from "./stripe-operation-context";

function extractCustomerId(session: {
	customer: string | { id: string } | null;
}): StripeCustomerId | null {
	if (typeof session.customer === "string") {
		return asStripeCustomerId(session.customer);
	}
	if (session.customer) {
		return asStripeCustomerId(session.customer.id);
	}
	return null;
}

function extractSubscriptionId(session: {
	subscription: string | { id: string } | null;
}): StripeSubscriptionId | null {
	if (typeof session.subscription === "string") {
		return asStripeSubscriptionId(session.subscription);
	}
	if (session.subscription) {
		return asStripeSubscriptionId(session.subscription.id);
	}
	return null;
}

function mapCheckoutSession(session: {
	id: string;
	url: string | null;
	customer: string | { id: string } | null;
	customer_details: { email: string | null; phone: string | null } | null;
	subscription: string | { id: string } | null;
	status: "open" | "complete" | "expired" | null;
	metadata: Record<string, string> | null;
}): StripeCheckoutSession {
	return {
		id: asStripeCheckoutSessionId(session.id),
		url: session.url ?? null,
		customerId: extractCustomerId(session),
		customerEmail: session.customer_details?.email ?? null,
		customerPhone: session.customer_details?.phone ?? null,
		subscriptionId: extractSubscriptionId(session),
		status: session.status ?? "expired",
		metadata: {
			inviteToken: session.metadata?.["inviteToken"],
			tierId: session.metadata?.["tierId"],
		},
	};
}

function handleLookupFailure(params: {
	failure: StripeLookupFailure;
	logger: StripeOperationContext["logger"];
	sessionId: StripeCheckoutSessionId;
	clock: StripeOperationContext["clock"];
	startTimeMs: number;
}): never | null {
	if (params.failure.outcome === "not_found") {
		logLookupNotFound({
			logger: params.logger,
			event: "memberships.stripe_gateway.checkout_session_not_found",
			identifierKey: "sessionId",
			identifierValue: params.sessionId,
			durationMs: getDurationMs(params.clock, params.startTimeMs),
		});
		return null;
	}

	logLookupFailed({
		logger: params.logger,
		event: "memberships.stripe_gateway.get_checkout_session_failed",
		identifierKey: "sessionId",
		identifierValue: params.sessionId,
		errorDetails: params.failure.details,
		durationMs: getDurationMs(params.clock, params.startTimeMs),
	});
	throw params.failure.error;
}

export function createGetCheckoutSessionOperation(
	dependencies: StripeOperationContext,
): StripeGateway["getCheckoutSession"] {
	const { stripe, logger, clock } = dependencies;

	return async (sessionId: StripeCheckoutSessionId) => {
		const startTimeMs = clock.now().getTime();
		logger.info({
			event: "memberships.stripe_gateway.get_checkout_session_started",
			details: { sessionId },
		});

		try {
			const session = await stripe.checkout.sessions.retrieve(sessionId, {
				expand: ["customer"],
			});
			const result = mapCheckoutSession(session);

			logLookupSucceededWithDuration({
				clock,
				startTimeMs,
				logger,
				event: "memberships.stripe_gateway.get_checkout_session_succeeded",
				identifierKey: "sessionId",
				identifierValue: sessionId,
				status: result.status,
			});
			return result;
		} catch (error) {
			const failure = resolveStripeLookupFailure({
				operation: "checkout.sessions.retrieve",
				error,
			});
			return handleLookupFailure({
				failure,
				logger,
				sessionId,
				clock,
				startTimeMs,
			});
		}
	};
}
