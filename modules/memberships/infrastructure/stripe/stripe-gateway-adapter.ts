import Stripe from "stripe";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { StripeGateway } from "../../application/ports/stripe-gateway";
import type { StripeConfig } from "../../config/server";
import { createCreateCheckoutSessionOperation } from "./operations/create-checkout-session";
import { createExpireCheckoutSessionOperation } from "./operations/expire-checkout-session";
import { createGetCheckoutSessionOperation } from "./operations/get-checkout-session";
import { createGetInvoiceOperation } from "./operations/get-invoice";
import { createGetSubscriptionOperation } from "./operations/get-subscription";
import { createVerifyWebhookSignatureOperation } from "./operations/verify-webhook-signature";

export interface StripeGatewayDependencies {
	config: StripeConfig;
	brandName?: string | undefined;
	logger?: Logger;
	clock?: Clock;
}

const defaultClock: Clock = {
	now: () => new Date(),
};

export function createStripeGateway(
	dependencies: StripeGatewayDependencies,
): StripeGateway {
	const { config, brandName } = dependencies;
	const logger =
		dependencies.logger ?? createLogger("memberships.stripe_gateway");
	const clock = dependencies.clock ?? defaultClock;

	const stripe = new Stripe(config.secretKey, {
		apiVersion: "2026-02-25.clover",
	});

	const operationContext = {
		stripe,
		logger,
		clock,
	};

	return {
		createCheckoutSession: createCreateCheckoutSessionOperation({
			...operationContext,
			brandName,
		}),
		getCheckoutSession: createGetCheckoutSessionOperation(operationContext),
		expireCheckoutSession:
			createExpireCheckoutSessionOperation(operationContext),
		getSubscription: createGetSubscriptionOperation(operationContext),
		getInvoice: createGetInvoiceOperation(operationContext),
		verifyWebhookSignature: createVerifyWebhookSignatureOperation({
			stripe,
			logger,
			config,
		}),
	};
}
