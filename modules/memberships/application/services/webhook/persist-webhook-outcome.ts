import type { Logger } from "@/modules/kernel/observability";
import { classifyWebhookRetryability } from "../../policies/webhook-retryability-policy";
import type { StripeWebhookDispatchResult } from "./dispatch-stripe-event";
import type {
	ReservedStripeWebhookEvent,
	WebhookProcessingStateService,
} from "./webhook-processing-state-service";

export type StripeWebhookDispatchOutcome =
	| {
			outcome: "processed";
			dispatchResult?: StripeWebhookDispatchResult;
	  }
	| {
			outcome: "failed";
			error: unknown;
			errorMessage: string;
	  };

export type PersistWebhookOutcomeResult =
	| {
			outcome: "processed";
			ack: "ok";
	  }
	| {
			outcome: "failed";
			ack: "ok" | "retry";
			errorMessage: string;
			retryable: boolean;
	  };

export interface PersistWebhookOutcomeDependencies {
	stateService: WebhookProcessingStateService;
	logger: Logger;
}

async function persistProcessedOutcome(params: {
	stateService: WebhookProcessingStateService;
	logger: Logger;
	reservation: ReservedStripeWebhookEvent;
}): Promise<PersistWebhookOutcomeResult> {
	try {
		await params.stateService.markProcessed({
			reservation: params.reservation,
		});
		return { outcome: "processed", ack: "ok" };
	} catch (error) {
		const errorMessage = error instanceof Error ? error.message : String(error);
		params.logger.error({
			event: "memberships.stripe_webhook.mark_processed_failed",
			error: errorMessage,
			details: {
				eventId: params.reservation.eventId,
				eventType: params.reservation.eventType,
			},
		});
		return {
			outcome: "failed",
			ack: "retry",
			errorMessage,
			retryable: true,
		};
	}
}

async function persistFailedOutcome(params: {
	stateService: WebhookProcessingStateService;
	logger: Logger;
	reservation: ReservedStripeWebhookEvent;
	dispatchOutcome: Extract<StripeWebhookDispatchOutcome, { outcome: "failed" }>;
}): Promise<PersistWebhookOutcomeResult> {
	let retryability = classifyWebhookRetryability(params.dispatchOutcome.error);
	try {
		if (retryability.retryable) {
			await params.stateService.markError({
				reservation: params.reservation,
				errorMessage: params.dispatchOutcome.errorMessage,
			});
		} else {
			await params.stateService.markProcessed({
				reservation: params.reservation,
			});
		}
	} catch (recordError) {
		const recordEvent = retryability.retryable
			? "memberships.stripe_webhook.mark_error_failed"
			: "memberships.stripe_webhook.mark_processed_failed";
		retryability = { retryable: true, ack: "retry" };
		params.logger.error({
			event: recordEvent,
			error:
				recordError instanceof Error
					? recordError.message
					: String(recordError),
			details: {
				eventId: params.reservation.eventId,
				eventType: params.reservation.eventType,
			},
		});
	}

	return {
		outcome: "failed",
		ack: retryability.ack,
		errorMessage: params.dispatchOutcome.errorMessage,
		retryable: retryability.retryable,
	};
}

export function createPersistWebhookOutcome(
	dependencies: PersistWebhookOutcomeDependencies,
): (params: {
	reservation: ReservedStripeWebhookEvent;
	dispatchOutcome: StripeWebhookDispatchOutcome;
}) => Promise<PersistWebhookOutcomeResult> {
	const { stateService, logger } = dependencies;

	return function persistWebhookOutcome(
		params,
	): Promise<PersistWebhookOutcomeResult> {
		if (params.dispatchOutcome.outcome === "processed") {
			return persistProcessedOutcome({
				stateService,
				logger,
				reservation: params.reservation,
			});
		}
		return persistFailedOutcome({
			stateService,
			logger,
			reservation: params.reservation,
			dispatchOutcome: params.dispatchOutcome,
		});
	};
}
