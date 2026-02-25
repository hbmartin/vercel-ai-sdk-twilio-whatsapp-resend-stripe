import type Stripe from "stripe";
import type { Logger } from "@/modules/kernel/observability";
import type { StripeSubscriptionId } from "../../domain";
import { asStripeSubscriptionId } from "../../domain";
import { classifyWebhookRetryability } from "../policies/webhook-retryability-policy";
import type { StripeEventRepository } from "../ports/stripe-event-repository";
import {
	createStripeEventDispatcher,
	type StripeWebhookDispatchResult,
	type StripeWebhookDispatchUseCases,
} from "../services/webhook/dispatch-stripe-event";
import {
	createPersistWebhookOutcome,
	type StripeWebhookDispatchOutcome,
} from "../services/webhook/persist-webhook-outcome";
import {
	type HandledStripeEvent,
	parseStripeEventForDispatch,
} from "../services/webhook/stripe-webhook-event-parser";
import {
	createWebhookProcessingStateService,
	type ReservedStripeWebhookEvent,
	type WebhookProcessingStateService,
} from "../services/webhook/webhook-processing-state-service";

export interface StripeWebhookUseCases extends StripeWebhookDispatchUseCases {}

export interface ProcessStripeWebhookEventDependencies {
	stripeEventRepository: StripeEventRepository;
	useCases: StripeWebhookUseCases;
	logger: Logger;
}

export interface ProcessStripeWebhookEventParams {
	event: Stripe.Event;
}

export interface DeferredSubscriptionSync {
	stripeSubscriptionId: StripeSubscriptionId;
}

export interface StripeWebhookNotification {
	title: string;
	message: string;
	eventId: string;
	eventType: string;
}

export type ProcessStripeWebhookEventResult =
	| {
			ack: "ok";
			notification?: StripeWebhookNotification;
			deferredSync?: DeferredSubscriptionSync;
	  }
	| {
			ack: "retry";
			notification?: StripeWebhookNotification;
	  };

interface StripeWebhookPipelineContext {
	logger: Logger;
}

interface StripeWebhookPipeline {
	stateService: WebhookProcessingStateService;
	dispatchHandledEvent: (
		event: HandledStripeEvent,
	) => Promise<StripeWebhookDispatchResult | undefined>;
	persistWebhookOutcome: ReturnType<typeof createPersistWebhookOutcome>;
	ctx: StripeWebhookPipelineContext;
}

function buildSuccessNotification(params: {
	event: HandledStripeEvent;
	eventId: string;
	eventType: string;
}): StripeWebhookNotification {
	if (params.event.eventType === "checkout.session.expired") {
		return {
			title: "Stripe Checkout Expired",
			message: JSON.stringify(params.event.safePayload),
			eventId: params.eventId,
			eventType: params.eventType,
		};
	}

	return {
		title: `Stripe: ${params.eventType}`,
		message: JSON.stringify(params.event.safePayload),
		eventId: params.eventId,
		eventType: params.eventType,
	};
}

function buildFailureNotification(params: {
	eventId: string;
	eventType: string;
	errorMessage: string;
}): StripeWebhookNotification {
	return {
		title: "Stripe Webhook Failed",
		message: `${params.eventType}: ${params.errorMessage}`,
		eventId: params.eventId,
		eventType: params.eventType,
	};
}

async function executeDispatch(params: {
	event: HandledStripeEvent;
	dispatchHandledEvent: (
		event: HandledStripeEvent,
	) => Promise<StripeWebhookDispatchResult | undefined>;
	ctx: StripeWebhookPipelineContext;
	eventId: string;
	eventType: string;
}): Promise<StripeWebhookDispatchOutcome> {
	try {
		const dispatchResult = await params.dispatchHandledEvent(params.event);
		return {
			outcome: "processed",
			dispatchResult,
		};
	} catch (error) {
		const errorMessage = error instanceof Error ? error.message : String(error);
		const retryability = classifyWebhookRetryability(error);
		params.ctx.logger.error({
			event: "memberships.stripe_webhook.processing_failed",
			error: errorMessage,
			details: {
				eventId: params.eventId,
				eventType: params.eventType,
				retryable: retryability.retryable,
			},
		});
		return {
			outcome: "failed",
			error,
			errorMessage,
		};
	}
}

function processUnhandledEvent(params: {
	ctx: StripeWebhookPipelineContext;
	reservation: ReservedStripeWebhookEvent;
}): ProcessStripeWebhookEventResult {
	params.ctx.logger.error({
		event: "memberships.stripe_webhook.unhandled_event_type",
		details: {
			eventId: params.reservation.eventId,
			eventType: params.reservation.eventType,
		},
	});

	return { ack: "ok" };
}

async function reserveStripeWebhookEvent(params: {
	stateService: WebhookProcessingStateService;
	eventId: string;
	eventType: string;
	payload: Record<string, unknown>;
}): Promise<
	| {
			outcome: "ack";
			result: ProcessStripeWebhookEventResult;
	  }
	| {
			outcome: "reserved";
			reservation: ReservedStripeWebhookEvent;
	  }
> {
	const reservation = await params.stateService.markProcessingIfNotProcessed({
		eventId: params.eventId,
		eventType: params.eventType,
		payload: params.payload,
	});

	if (reservation.outcome === "ack_ok") {
		return { outcome: "ack", result: { ack: "ok" } };
	}
	if (reservation.outcome === "ack_retry") {
		return { outcome: "ack", result: { ack: "retry" } };
	}
	return { outcome: "reserved", reservation: reservation.reservation };
}

async function processUnhandledParsedEvent(params: {
	pipeline: StripeWebhookPipeline;
	reservation: ReservedStripeWebhookEvent;
	eventId: string;
	eventType: string;
}): Promise<ProcessStripeWebhookEventResult> {
	const persistUnhandled = await params.pipeline.persistWebhookOutcome({
		reservation: params.reservation,
		dispatchOutcome: { outcome: "processed" },
	});
	if (persistUnhandled.outcome === "processed") {
		return processUnhandledEvent({
			ctx: params.pipeline.ctx,
			reservation: params.reservation,
		});
	}
	return {
		ack: persistUnhandled.ack,
		notification: buildFailureNotification({
			eventId: params.eventId,
			eventType: params.eventType,
			errorMessage: persistUnhandled.errorMessage,
		}),
	};
}

function extractDeferredSync(
	event: HandledStripeEvent,
): DeferredSubscriptionSync | undefined {
	if (event.eventType !== "checkout.session.completed") {
		return undefined;
	}
	const subscription = event.data.subscription;
	if (typeof subscription === "string") {
		return { stripeSubscriptionId: asStripeSubscriptionId(subscription) };
	}
	if (
		subscription &&
		typeof subscription === "object" &&
		"id" in subscription
	) {
		return { stripeSubscriptionId: asStripeSubscriptionId(subscription.id) };
	}
	return undefined;
}

function resolveDeferredSync(params: {
	event: HandledStripeEvent;
	dispatchResult: StripeWebhookDispatchResult | undefined;
}): DeferredSubscriptionSync | undefined {
	return (
		extractDeferredSync(params.event) ?? params.dispatchResult?.deferredSync
	);
}

async function processHandledParsedEvent(params: {
	pipeline: StripeWebhookPipeline;
	event: HandledStripeEvent;
	reservation: ReservedStripeWebhookEvent;
	eventId: string;
	eventType: string;
}): Promise<ProcessStripeWebhookEventResult> {
	const dispatchOutcome = await executeDispatch({
		event: params.event,
		dispatchHandledEvent: params.pipeline.dispatchHandledEvent,
		ctx: params.pipeline.ctx,
		eventId: params.eventId,
		eventType: params.eventType,
	});
	const persistence = await params.pipeline.persistWebhookOutcome({
		reservation: params.reservation,
		dispatchOutcome,
	});
	if (persistence.outcome === "processed") {
		return {
			ack: "ok",
			notification: buildSuccessNotification({
				event: params.event,
				eventId: params.eventId,
				eventType: params.eventType,
			}),
			deferredSync:
				dispatchOutcome.outcome === "processed"
					? resolveDeferredSync({
							event: params.event,
							dispatchResult: dispatchOutcome.dispatchResult,
						})
					: undefined,
		};
	}
	return {
		ack: persistence.ack,
		notification: buildFailureNotification({
			eventId: params.eventId,
			eventType: params.eventType,
			errorMessage: persistence.errorMessage,
		}),
	};
}

function createStripeWebhookProcessor(
	pipeline: StripeWebhookPipeline,
): (
	params: ProcessStripeWebhookEventParams,
) => Promise<ProcessStripeWebhookEventResult> {
	return async function processStripeWebhookEvent(
		params: ProcessStripeWebhookEventParams,
	): Promise<ProcessStripeWebhookEventResult> {
		const eventId = params.event.id;
		const eventType = params.event.type;
		const parsedEvent = parseStripeEventForDispatch(params.event);

		pipeline.ctx.logger.info({
			event: "memberships.stripe_webhook.received",
			details: { eventId, eventType },
		});

		const reservation = await reserveStripeWebhookEvent({
			stateService: pipeline.stateService,
			eventId,
			eventType,
			payload: parsedEvent.safePayload,
		});
		if (reservation.outcome === "ack") {
			return reservation.result;
		}

		pipeline.ctx.logger.info({
			event: "memberships.stripe_webhook.dispatch",
			details: {
				eventId,
				eventType,
				handler: parsedEvent.dispatchHandler,
				// objectId lets operators detect semantic duplicates: two distinct
				// event IDs for the same (eventType + objectId) pair that slip
				// past stripeEventId dedup. All handlers are idempotent so these
				// are safe to process, but high-frequency occurrences indicate a
				// Stripe delivery anomaly worth investigating.
				objectId:
					parsedEvent.safePayload["sessionId"] ??
					parsedEvent.safePayload["subscriptionId"] ??
					parsedEvent.safePayload["invoiceId"] ??
					parsedEvent.safePayload["objectId"],
			},
		});

		if (parsedEvent.kind !== "handled") {
			return processUnhandledParsedEvent({
				pipeline,
				reservation: reservation.reservation,
				eventId,
				eventType,
			});
		}
		return processHandledParsedEvent({
			pipeline,
			event: parsedEvent,
			reservation: reservation.reservation,
			eventId,
			eventType,
		});
	};
}

export function createProcessStripeWebhookEvent(
	dependencies: ProcessStripeWebhookEventDependencies,
): (
	params: ProcessStripeWebhookEventParams,
) => Promise<ProcessStripeWebhookEventResult> {
	const stateService = createWebhookProcessingStateService({
		stripeEventRepository: dependencies.stripeEventRepository,
		logger: dependencies.logger,
	});
	const dispatchHandledEvent = createStripeEventDispatcher({
		useCases: dependencies.useCases,
		logger: dependencies.logger,
	});
	const persistWebhookOutcome = createPersistWebhookOutcome({
		stateService,
		logger: dependencies.logger,
	});
	return createStripeWebhookProcessor({
		stateService,
		dispatchHandledEvent,
		persistWebhookOutcome,
		ctx: {
			logger: dependencies.logger,
		},
	});
}
