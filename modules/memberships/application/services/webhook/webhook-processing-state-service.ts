import type { Logger } from "@/modules/kernel/observability";
import { asStripeEventId, type StripeEventId } from "../../../domain";
import type { StripeEventRepository } from "../../ports/stripe-event-repository";

export interface ReserveStripeWebhookEventParams {
	eventId: string;
	eventType: string;
	payload: Record<string, unknown>;
}

export interface ReservedStripeWebhookEvent {
	transition: "reserved";
	stripeEventId: StripeEventId;
	eventId: string;
	eventType: string;
}

export type ReserveStripeWebhookEventResult =
	| {
			outcome: "reserved";
			reservation: ReservedStripeWebhookEvent;
			retrying: boolean;
	  }
	| {
			outcome: "ack_ok";
			reason: "duplicate";
			status: "pending" | "processing" | "processed";
	  }
	| {
			outcome: "ack_retry";
			reason: "reservation_failed";
			errorMessage: string;
	  };

export interface WebhookProcessingStateService {
	markProcessingIfNotProcessed(
		params: ReserveStripeWebhookEventParams,
	): Promise<ReserveStripeWebhookEventResult>;
	markProcessed(params: {
		reservation: ReservedStripeWebhookEvent;
	}): Promise<void>;
	markError(params: {
		reservation: ReservedStripeWebhookEvent;
		errorMessage: string;
	}): Promise<void>;
}

export interface WebhookProcessingStateServiceDependencies {
	stripeEventRepository: StripeEventRepository;
	logger: Logger;
}

function createReservation(params: {
	eventId: string;
	eventType: string;
}): ReservedStripeWebhookEvent {
	return {
		transition: "reserved",
		stripeEventId: asStripeEventId(params.eventId),
		eventId: params.eventId,
		eventType: params.eventType,
	};
}

export function createWebhookProcessingStateService(
	dependencies: WebhookProcessingStateServiceDependencies,
): WebhookProcessingStateService {
	const { stripeEventRepository, logger } = dependencies;

	return {
		async markProcessingIfNotProcessed(
			params: ReserveStripeWebhookEventParams,
		): Promise<ReserveStripeWebhookEventResult> {
			const markResult =
				await stripeEventRepository.markProcessingIfNotProcessed({
					stripeEventId: asStripeEventId(params.eventId),
					eventType: params.eventType,
					payload: params.payload,
				});

			if (markResult.outcome === "duplicate") {
				logger.info({
					event: "memberships.stripe_webhook.duplicate_skipped",
					details: {
						eventId: params.eventId,
						eventType: params.eventType,
						status: markResult.status,
					},
				});
				return {
					outcome: "ack_ok",
					reason: "duplicate",
					status: markResult.status,
				};
			}

			if (markResult.outcome === "error") {
				logger.error({
					event: "memberships.stripe_webhook.mark_processing_failed",
					error: markResult.error.message,
					details: { eventId: params.eventId, eventType: params.eventType },
				});
				return {
					outcome: "ack_retry",
					reason: "reservation_failed",
					errorMessage: markResult.error.message,
				};
			}

			if (markResult.outcome === "retry") {
				logger.info({
					event: "memberships.stripe_webhook.retrying_failed_event",
					details: { eventId: params.eventId, eventType: params.eventType },
				});
			}

			return {
				outcome: "reserved",
				reservation: createReservation({
					eventId: params.eventId,
					eventType: params.eventType,
				}),
				retrying: markResult.outcome === "retry",
			};
		},

		markProcessed: ({ reservation }) =>
			stripeEventRepository.markProcessed(reservation.stripeEventId),

		markError: ({ reservation, errorMessage }) =>
			stripeEventRepository.markError(reservation.stripeEventId, errorMessage),
	};
}
