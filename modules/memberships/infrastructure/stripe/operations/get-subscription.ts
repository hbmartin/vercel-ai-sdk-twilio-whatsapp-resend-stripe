import type { StripeGateway } from "../../../application/ports/stripe-gateway";
import {
	StripeSubscriptionBillingPeriodMissingError,
	StripeSubscriptionCustomerMissingError,
	type StripeSubscriptionId,
} from "../../../domain";
import { resolveStripeLookupFailure } from "../errors/stripe-error-bridge";
import { mapStripeSubscription } from "../stripe-subscription-mapper";
import {
	getDurationMs,
	logLookupFailed,
	logLookupNotFound,
} from "../telemetry/stripe-telemetry";
import type { StripeOperationContext } from "./stripe-operation-context";

export function createGetSubscriptionOperation(
	dependencies: StripeOperationContext,
): StripeGateway["getSubscription"] {
	const { stripe, logger, clock } = dependencies;

	return async (subscriptionId: StripeSubscriptionId) => {
		const startTimeMs = clock.now().getTime();
		logger.info({
			event: "memberships.stripe_gateway.get_subscription_started",
			details: { subscriptionId },
		});

		try {
			const subscription = await stripe.subscriptions.retrieve(subscriptionId);
			const mappedSubscription = mapStripeSubscription(
				subscription,
				subscriptionId,
			);
			logger.info({
				event: "memberships.stripe_gateway.get_subscription_succeeded",
				details: {
					subscriptionId,
					status: mappedSubscription.status,
					durationMs: getDurationMs(clock, startTimeMs),
				},
			});
			return mappedSubscription;
		} catch (error) {
			if (
				error instanceof StripeSubscriptionCustomerMissingError ||
				error instanceof StripeSubscriptionBillingPeriodMissingError
			) {
				logger.error({
					event: "memberships.stripe_gateway.get_subscription_failed",
					error: error.message,
					details: {
						subscriptionId,
						durationMs: getDurationMs(clock, startTimeMs),
					},
				});
				throw error;
			}

			const failure = resolveStripeLookupFailure({
				operation: "subscriptions.retrieve",
				error,
			});
			if (failure.outcome === "not_found") {
				logLookupNotFound({
					logger,
					event: "memberships.stripe_gateway.subscription_not_found",
					identifierKey: "subscriptionId",
					identifierValue: subscriptionId,
					durationMs: getDurationMs(clock, startTimeMs),
				});
				return null;
			}

			logLookupFailed({
				logger,
				event: "memberships.stripe_gateway.get_subscription_failed",
				identifierKey: "subscriptionId",
				identifierValue: subscriptionId,
				errorDetails: failure.details,
				durationMs: getDurationMs(clock, startTimeMs),
			});
			throw failure.error;
		}
	};
}
