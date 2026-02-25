import type Stripe from "stripe";
import type {
	CreateCheckoutSessionParams,
	StripeGateway,
} from "../../../application/ports/stripe-gateway";
import {
	asStripeCheckoutSessionId,
	asStripeCustomerId,
	StripeCheckoutSessionUrlMissingError,
	type StripeCustomerId,
} from "../../../domain";
import {
	parseStripeError,
	toStripeGatewayError,
} from "../errors/stripe-error-bridge";
import {
	buildCheckoutSessionParams,
	type ResolvedCustomer,
} from "../stripe-checkout-session-params-mapper";
import { getDurationMs } from "../telemetry/stripe-telemetry";
import type { StripeOperationContext } from "./stripe-operation-context";

export interface CreateCheckoutSessionOperationDependencies
	extends StripeOperationContext {
	brandName?: string | undefined;
}

async function resolveCustomerForCheckout(params: {
	stripe: Stripe;
	checkoutParams: CreateCheckoutSessionParams;
	logger: StripeOperationContext["logger"];
	clock: StripeOperationContext["clock"];
}): Promise<ResolvedCustomer> {
	const { stripe, logger, clock, checkoutParams } = params;

	if (checkoutParams.existingCustomerId) {
		return { customer: checkoutParams.existingCustomerId };
	}

	const startTimeMs = clock.now().getTime();
	logger.info({
		event: "memberships.stripe_gateway.create_customer_started",
		details: { email: checkoutParams.customerEmail },
	});

	try {
		const customer = await stripe.customers.create(
			{
				email: checkoutParams.customerEmail,
				...(checkoutParams.customerName
					? { name: checkoutParams.customerName }
					: {}),
				...(checkoutParams.customerPhone
					? { phone: checkoutParams.customerPhone }
					: {}),
			},
			{ idempotencyKey: `customer:${checkoutParams.metadata.inviteToken}` },
		);

		logger.info({
			event: "memberships.stripe_gateway.create_customer_succeeded",
			details: {
				customerId: customer.id,
				durationMs: getDurationMs(clock, startTimeMs),
			},
		});

		return { customer: asStripeCustomerId(customer.id) };
	} catch (error) {
		const details = parseStripeError(error);
		logger.error({
			event: "memberships.stripe_gateway.create_customer_failed",
			error: details.message,
			details: {
				email: checkoutParams.customerEmail,
				statusCode: details.statusCode,
				stripeCode: details.stripeCode,
				requestId: details.requestId,
				durationMs: getDurationMs(clock, startTimeMs),
			},
		});
		throw toStripeGatewayError("customers.create", details);
	}
}

function logCheckoutSessionStart(
	logger: StripeOperationContext["logger"],
	params: CreateCheckoutSessionParams,
): void {
	logger.info({
		event: "memberships.stripe_gateway.create_checkout_session",
		details: {
			tierId: params.metadata.tierId,
			trialDays: params.trialDays,
		},
	});
}

function logCheckoutSessionFailure(params: {
	logger: StripeOperationContext["logger"];
	checkoutParams: CreateCheckoutSessionParams;
	errorDetails: ReturnType<typeof parseStripeError>;
	durationMs: number;
}): void {
	params.logger.error({
		event: "memberships.stripe_gateway.create_checkout_session_failed",
		error: params.errorDetails.message,
		details: {
			tierId: params.checkoutParams.metadata.tierId,
			statusCode: params.errorDetails.statusCode,
			stripeCode: params.errorDetails.stripeCode,
			requestId: params.errorDetails.requestId,
			durationMs: params.durationMs,
		},
	});
}

function logCheckoutSessionCreated(params: {
	logger: StripeOperationContext["logger"];
	session: Stripe.Checkout.Session;
	durationMs: number;
}): void {
	params.logger.info({
		event: "memberships.stripe_gateway.checkout_session_created",
		details: {
			sessionId: params.session.id,
			customerId: params.session.customer,
			durationMs: params.durationMs,
		},
	});
}

export function createCreateCheckoutSessionOperation(
	dependencies: CreateCheckoutSessionOperationDependencies,
): StripeGateway["createCheckoutSession"] {
	const { stripe, logger, brandName, clock } = dependencies;

	return async (params: CreateCheckoutSessionParams) => {
		logCheckoutSessionStart(logger, params);
		const startTimeMs = clock.now().getTime();

		const resolvedCustomer = await resolveCustomerForCheckout({
			stripe,
			logger,
			clock,
			checkoutParams: params,
		});
		const sessionParams = buildCheckoutSessionParams({
			checkoutParams: params,
			resolvedCustomer,
			brandName,
		});

		let session: Stripe.Checkout.Session;
		try {
			session = await stripe.checkout.sessions.create(sessionParams, {
				idempotencyKey: params.idempotencyKey,
			});
		} catch (error) {
			const details = parseStripeError(error);
			logCheckoutSessionFailure({
				logger,
				checkoutParams: params,
				errorDetails: details,
				durationMs: getDurationMs(clock, startTimeMs),
			});
			throw toStripeGatewayError("checkout.sessions.create", details);
		}

		logCheckoutSessionCreated({
			logger,
			session,
			durationMs: getDurationMs(clock, startTimeMs),
		});

		if (!session.url) {
			throw new StripeCheckoutSessionUrlMissingError(
				asStripeCheckoutSessionId(session.id),
			);
		}

		return {
			id: asStripeCheckoutSessionId(session.id),
			url: session.url,
			customerId:
				typeof session.customer === "string"
					? asStripeCustomerId(session.customer)
					: (null as StripeCustomerId | null),
		};
	};
}
