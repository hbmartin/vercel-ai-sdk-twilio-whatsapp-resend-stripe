import type {
	ExpireCheckoutSessionResult,
	StripeGateway,
} from "../../../application/ports/stripe-gateway";
import type { StripeCheckoutSessionId } from "../../../domain";
import {
	isStripeNotFound,
	parseStripeError,
	toStripeGatewayError,
} from "../errors/stripe-error-bridge";
import { getDurationMs } from "../telemetry/stripe-telemetry";
import type { StripeOperationContext } from "./stripe-operation-context";

function logExpireCheckoutSessionNotFound(params: {
	logger: StripeOperationContext["logger"];
	clock: StripeOperationContext["clock"];
	sessionId: StripeCheckoutSessionId;
	startTimeMs: number;
}): "not_found" {
	params.logger.info({
		event: "memberships.stripe_gateway.expire_checkout_session_not_found",
		details: {
			sessionId: params.sessionId,
			durationMs: getDurationMs(params.clock, params.startTimeMs),
		},
	});
	return "not_found";
}

async function resolveExpireCheckoutSessionTerminalFallback(params: {
	stripe: StripeOperationContext["stripe"];
	logger: StripeOperationContext["logger"];
	clock: StripeOperationContext["clock"];
	sessionId: StripeCheckoutSessionId;
	startTimeMs: number;
}): Promise<ExpireCheckoutSessionResult | null> {
	try {
		const session = await params.stripe.checkout.sessions.retrieve(
			params.sessionId,
		);
		const status = session.status ?? "expired";
		if (status === "open") {
			return null;
		}
		params.logger.info({
			event:
				"memberships.stripe_gateway.expire_checkout_session_already_terminal",
			details: {
				sessionId: params.sessionId,
				status,
				durationMs: getDurationMs(params.clock, params.startTimeMs),
			},
		});
		return "already_terminal";
	} catch (retrieveError) {
		const retrieveDetails = parseStripeError(retrieveError);
		if (isStripeNotFound(retrieveDetails)) {
			return logExpireCheckoutSessionNotFound(params);
		}
		return null;
	}
}

async function expireCheckoutSessionWithFallback(params: {
	stripe: StripeOperationContext["stripe"];
	logger: StripeOperationContext["logger"];
	clock: StripeOperationContext["clock"];
	sessionId: StripeCheckoutSessionId;
	startTimeMs: number;
}): Promise<ExpireCheckoutSessionResult> {
	try {
		const expiredSession = await params.stripe.checkout.sessions.expire(
			params.sessionId,
		);
		const status = expiredSession.status ?? "expired";
		const outcome: ExpireCheckoutSessionResult =
			status === "expired" ? "expired" : "already_terminal";

		params.logger.info({
			event: "memberships.stripe_gateway.expire_checkout_session_succeeded",
			details: {
				sessionId: params.sessionId,
				status,
				outcome,
				durationMs: getDurationMs(params.clock, params.startTimeMs),
			},
		});
		return outcome;
	} catch (error) {
		const details = parseStripeError(error);
		if (isStripeNotFound(details)) {
			return logExpireCheckoutSessionNotFound(params);
		}

		const fallbackResult =
			await resolveExpireCheckoutSessionTerminalFallback(params);
		if (fallbackResult) {
			return fallbackResult;
		}

		params.logger.error({
			event: "memberships.stripe_gateway.expire_checkout_session_failed",
			error: details.message,
			details: {
				sessionId: params.sessionId,
				statusCode: details.statusCode,
				stripeCode: details.stripeCode,
				requestId: details.requestId,
				durationMs: getDurationMs(params.clock, params.startTimeMs),
			},
		});
		throw toStripeGatewayError("checkout.sessions.expire", details);
	}
}

export function createExpireCheckoutSessionOperation(
	dependencies: StripeOperationContext,
): StripeGateway["expireCheckoutSession"] {
	const { stripe, logger, clock } = dependencies;

	return (sessionId: StripeCheckoutSessionId) => {
		const startTimeMs = clock.now().getTime();
		logger.info({
			event: "memberships.stripe_gateway.expire_checkout_session_started",
			details: { sessionId },
		});

		return expireCheckoutSessionWithFallback({
			stripe,
			logger,
			clock,
			sessionId,
			startTimeMs,
		});
	};
}
