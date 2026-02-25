import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import { RetryableStripeWebhookError } from "@/modules/memberships/application/policies/webhook-retryability-policy";
import { createPersistWebhookOutcome } from "@/modules/memberships/application/services/webhook/persist-webhook-outcome";
import type { WebhookProcessingStateService } from "@/modules/memberships/application/services/webhook/webhook-processing-state-service";

const createLogger = (): Logger => ({
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
	debug: vi.fn(),
	child: vi.fn().mockReturnThis(),
});

const createStateService = (): WebhookProcessingStateService => ({
	markProcessingIfNotProcessed: vi.fn(),
	markProcessed: vi.fn().mockResolvedValue(undefined),
	markError: vi.fn().mockResolvedValue(undefined),
});

const reservation = {
	transition: "reserved" as const,
	stripeEventId: "evt_test_123" as const,
	eventId: "evt_test_123",
	eventType: "checkout.session.completed",
};

describe("persist webhook outcome", () => {
	it("marks processed outcome as processed and acks ok", async () => {
		const stateService = createStateService();
		const persist = createPersistWebhookOutcome({
			stateService,
			logger: createLogger(),
		});

		const result = await persist({
			reservation,
			dispatchOutcome: { outcome: "processed" },
		});

		expect(result).toEqual({ outcome: "processed", ack: "ok" });
		expect(stateService.markProcessed).toHaveBeenCalledWith({ reservation });
	});

	it("returns retry when marking processed fails", async () => {
		const stateService = createStateService();
		vi.mocked(stateService.markProcessed).mockRejectedValue(
			new Error("db unavailable"),
		);
		const persist = createPersistWebhookOutcome({
			stateService,
			logger: createLogger(),
		});

		const result = await persist({
			reservation,
			dispatchOutcome: { outcome: "processed" },
		});

		expect(result).toEqual({
			outcome: "failed",
			ack: "retry",
			errorMessage: "db unavailable",
			retryable: true,
		});
	});

	it("marks non-system failures as terminal processed", async () => {
		const stateService = createStateService();
		const persist = createPersistWebhookOutcome({
			stateService,
			logger: createLogger(),
		});

		const result = await persist({
			reservation,
			dispatchOutcome: {
				outcome: "failed",
				error: new AppError({
					code: "not_found:membership_invite",
					message: "Invite missing",
					category: "not_found",
				}),
				errorMessage: "Invite missing",
			},
		});

		expect(result).toEqual({
			outcome: "failed",
			ack: "ok",
			errorMessage: "Invite missing",
			retryable: false,
		});
		expect(stateService.markProcessed).toHaveBeenCalledWith({ reservation });
		expect(stateService.markError).not.toHaveBeenCalled();
	});

	it("marks retryable failures as error and acks retry", async () => {
		const stateService = createStateService();
		const persist = createPersistWebhookOutcome({
			stateService,
			logger: createLogger(),
		});
		const error = new RetryableStripeWebhookError({
			sessionId: "cs_test_123",
			reason: "transaction_failed",
		});

		const result = await persist({
			reservation,
			dispatchOutcome: {
				outcome: "failed",
				error,
				errorMessage: error.message,
			},
		});

		expect(result).toEqual({
			outcome: "failed",
			ack: "retry",
			errorMessage: "Stripe checkout completed event should be retried.",
			retryable: true,
		});
		expect(stateService.markError).toHaveBeenCalledWith({
			reservation,
			errorMessage: "Stripe checkout completed event should be retried.",
		});
	});

	it("forces retry when persisting failure state also fails", async () => {
		const stateService = createStateService();
		vi.mocked(stateService.markError).mockRejectedValue(
			new Error("write failure"),
		);
		const persist = createPersistWebhookOutcome({
			stateService,
			logger: createLogger(),
		});

		const result = await persist({
			reservation,
			dispatchOutcome: {
				outcome: "failed",
				error: new Error("transient"),
				errorMessage: "transient",
			},
		});

		expect(result).toEqual({
			outcome: "failed",
			ack: "retry",
			errorMessage: "transient",
			retryable: true,
		});
	});
});
