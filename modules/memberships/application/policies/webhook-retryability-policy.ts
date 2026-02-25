import { AppError } from "@/modules/kernel/domain";

export type CheckoutCompletionFailureReason =
	| "session_not_complete"
	| "missing_metadata"
	| "invalid_metadata"
	| "missing_subscription_data"
	| "transaction_failed";

const RETRYABLE_CHECKOUT_COMPLETION_FAILURE_REASONS =
	new Set<CheckoutCompletionFailureReason>([
		"session_not_complete",
		"transaction_failed",
	]);

export class RetryableStripeWebhookError extends AppError {
	constructor(details: {
		sessionId: string;
		reason: string;
	}) {
		super({
			code: "server_error:stripe_webhook_retryable_checkout_processing_failed",
			message: "Stripe checkout completed event should be retried.",
			category: "system",
			details,
		});
		this.name = "RetryableStripeWebhookError";
	}
}

export interface WebhookRetryabilityDecision {
	retryable: boolean;
	ack: "ok" | "retry";
}

export function isRetryableCheckoutCompletionFailureReason(
	reason: CheckoutCompletionFailureReason,
): boolean {
	return RETRYABLE_CHECKOUT_COMPLETION_FAILURE_REASONS.has(reason);
}

export function classifyWebhookRetryability(
	error: unknown,
): WebhookRetryabilityDecision {
	if (error instanceof RetryableStripeWebhookError) {
		return { retryable: true, ack: "retry" };
	}
	if (error instanceof AppError && error.category !== "system") {
		return { retryable: false, ack: "ok" };
	}
	return { retryable: true, ack: "retry" };
}
