import { describe, expect, it } from "vitest";
import { AppError } from "@/modules/kernel/domain";
import {
	classifyWebhookRetryability,
	isRetryableCheckoutCompletionFailureReason,
	RetryableStripeWebhookError,
} from "@/modules/memberships/application/policies/webhook-retryability-policy";

describe("webhook retryability policy", () => {
	it("marks known checkout completion retry reasons as retryable", () => {
		expect(
			isRetryableCheckoutCompletionFailureReason("session_not_complete"),
		).toBe(true);
		expect(
			isRetryableCheckoutCompletionFailureReason("transaction_failed"),
		).toBe(true);
	});

	it("marks non-retry checkout completion reasons as terminal", () => {
		expect(isRetryableCheckoutCompletionFailureReason("missing_metadata")).toBe(
			false,
		);
		expect(isRetryableCheckoutCompletionFailureReason("invalid_metadata")).toBe(
			false,
		);
		expect(
			isRetryableCheckoutCompletionFailureReason("missing_subscription_data"),
		).toBe(false);
	});

	it("classifies explicit retryable webhook errors as retry", () => {
		const decision = classifyWebhookRetryability(
			new RetryableStripeWebhookError({
				sessionId: "cs_test_123",
				reason: "session_not_complete",
			}),
		);

		expect(decision).toEqual({ retryable: true, ack: "retry" });
	});

	it("classifies non-system AppError as terminal ack", () => {
		const decision = classifyWebhookRetryability(
			new AppError({
				code: "not_found:subscription",
				message: "Subscription not found",
				category: "not_found",
			}),
		);

		expect(decision).toEqual({ retryable: false, ack: "ok" });
	});

	it("classifies unknown errors as retryable", () => {
		const decision = classifyWebhookRetryability(new Error("boom"));
		expect(decision).toEqual({ retryable: true, ack: "retry" });
	});
});
