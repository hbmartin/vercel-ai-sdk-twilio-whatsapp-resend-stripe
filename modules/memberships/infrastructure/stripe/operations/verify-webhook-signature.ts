import type Stripe from "stripe";
import type { Logger } from "@/modules/kernel/observability";
import type { StripeGateway } from "../../../application/ports/stripe-gateway";
import type { StripeConfig } from "../../../config/server";
import { StripeWebhookSignatureError } from "../../../domain";

export interface VerifyWebhookSignatureOperationDependencies {
	stripe: Stripe;
	logger: Logger;
	config: StripeConfig;
}

export function createVerifyWebhookSignatureOperation(
	dependencies: VerifyWebhookSignatureOperationDependencies,
): StripeGateway["verifyWebhookSignature"] {
	const { stripe, logger, config } = dependencies;

	return (
		payload: string | Buffer,
		signature: string,
	): { event: Stripe.Event } => {
		try {
			const event = stripe.webhooks.constructEvent(
				payload,
				signature,
				config.webhookSecret,
			);
			return { event };
		} catch (error) {
			const message =
				error instanceof Error ? error.message : "Invalid signature";
			logger.error({
				event: "memberships.stripe_gateway.verify_webhook_signature_failed",
				error: message,
			});
			throw new StripeWebhookSignatureError(message, { cause: error });
		}
	};
}
