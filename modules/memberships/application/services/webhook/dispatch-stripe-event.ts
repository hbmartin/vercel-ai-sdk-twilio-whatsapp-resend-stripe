import type { Logger } from "@/modules/kernel/observability";
import {
	asInviteToken,
	asStripeCheckoutSessionId,
	asStripeSubscriptionId,
	type StripeSubscriptionId,
} from "../../../domain";
import {
	type CheckoutCompletionFailureReason,
	isRetryableCheckoutCompletionFailureReason,
	RetryableStripeWebhookError,
} from "../../policies/webhook-retryability-policy";
import {
	type CheckoutSessionPayload,
	type HandledStripeEvent,
	type InvoicePayload,
	resolveInvoiceSubscriptionId,
	type SubscriptionPayload,
} from "./stripe-webhook-event-parser";

export interface StripeWebhookDispatchUseCases {
	processCheckoutCompleted(params: {
		sessionId: ReturnType<typeof asStripeCheckoutSessionId>;
	}): Promise<{
		success: boolean;
		reason?: CheckoutCompletionFailureReason;
		stripeSubscriptionId?: StripeSubscriptionId;
	}>;
	expireCheckoutSessionInvite(params: {
		sessionId: ReturnType<typeof asStripeCheckoutSessionId>;
		inviteToken: ReturnType<typeof asInviteToken>;
	}): Promise<
		| { outcome: "expired"; inviteId: string; userId: string }
		| { outcome: "skipped"; reason: string }
	>;
	syncSubscriptionStatus(params: {
		stripeSubscriptionId: ReturnType<typeof asStripeSubscriptionId>;
	}): Promise<unknown>;
}

export interface StripeWebhookDispatchResult {
	deferredSync?: {
		stripeSubscriptionId: StripeSubscriptionId;
	};
}

export interface StripeWebhookDispatchContext {
	useCases: StripeWebhookDispatchUseCases;
	logger: Logger;
}

function isSubscriptionMode(params: {
	ctx: StripeWebhookDispatchContext;
	sessionId: string;
	mode: string;
}): boolean {
	if (params.mode === "subscription") {
		return true;
	}

	params.ctx.logger.info({
		event: "memberships.stripe_webhook.skipped_non_subscription",
		details: { sessionId: params.sessionId, mode: params.mode },
	});
	return false;
}

function resolveSubscriptionCheckoutSessionId(params: {
	ctx: StripeWebhookDispatchContext;
	session: CheckoutSessionPayload;
}): ReturnType<typeof asStripeCheckoutSessionId> | undefined {
	if (
		!isSubscriptionMode({
			ctx: params.ctx,
			sessionId: params.session.id,
			mode: params.session.mode,
		})
	) {
		return undefined;
	}
	return asStripeCheckoutSessionId(params.session.id);
}

function resolveSubscriptionSessionOrSkip(params: {
	ctx: StripeWebhookDispatchContext;
	session: CheckoutSessionPayload;
}): ReturnType<typeof asStripeCheckoutSessionId> | undefined {
	return resolveSubscriptionCheckoutSessionId({
		ctx: params.ctx,
		session: params.session,
	});
}

function withSubscriptionCheckoutSession(params: {
	ctx: StripeWebhookDispatchContext;
	session: CheckoutSessionPayload;
	run: (
		sessionId: ReturnType<typeof asStripeCheckoutSessionId>,
	) => Promise<StripeWebhookDispatchResult | undefined>;
}): Promise<StripeWebhookDispatchResult | undefined> {
	const sessionId = resolveSubscriptionSessionOrSkip({
		ctx: params.ctx,
		session: params.session,
	});
	if (!sessionId) {
		return Promise.resolve(undefined);
	}
	return params.run(sessionId);
}

async function dispatchCheckoutCompleted(params: {
	ctx: StripeWebhookDispatchContext;
	session: CheckoutSessionPayload;
}): Promise<StripeWebhookDispatchResult> {
	const result = await withSubscriptionCheckoutSession({
		ctx: params.ctx,
		session: params.session,
		run: async (sessionId) => {
			const checkoutResult = await params.ctx.useCases.processCheckoutCompleted(
				{
					sessionId,
				},
			);
			if (checkoutResult.success) {
				return checkoutResult.stripeSubscriptionId
					? {
							deferredSync: {
								stripeSubscriptionId: checkoutResult.stripeSubscriptionId,
							},
						}
					: {};
			}

			const retryable = checkoutResult.reason
				? isRetryableCheckoutCompletionFailureReason(checkoutResult.reason)
				: false;
			params.ctx.logger.warn({
				event: "memberships.stripe_webhook.checkout_processing_failed",
				details: {
					sessionId,
					reason: checkoutResult.reason,
					retryable,
				},
			});

			if (retryable) {
				throw new RetryableStripeWebhookError({
					sessionId,
					reason: checkoutResult.reason ?? "unknown",
				});
			}
			return {};
		},
	});
	return result ?? {};
}

function dispatchCheckoutExpired(params: {
	ctx: StripeWebhookDispatchContext;
	session: CheckoutSessionPayload;
}): Promise<StripeWebhookDispatchResult | undefined> {
	return withSubscriptionCheckoutSession({
		ctx: params.ctx,
		session: params.session,
		run: async (sessionId) => {
			const inviteTokenRaw = params.session.metadata?.["inviteToken"];
			if (!inviteTokenRaw) {
				params.ctx.logger.info({
					event:
						"memberships.stripe_webhook.checkout_expired_missing_invite_token",
					details: { sessionId },
				});
				return undefined;
			}

			let inviteToken: ReturnType<typeof asInviteToken>;
			try {
				inviteToken = asInviteToken(inviteTokenRaw);
			} catch (error) {
				params.ctx.logger.warn({
					event: "memberships.stripe_webhook.checkout_expired_invalid_token",
					error: error instanceof Error ? error.message : String(error),
					details: { sessionId },
				});
				return undefined;
			}

			const result = await params.ctx.useCases.expireCheckoutSessionInvite({
				sessionId,
				inviteToken,
			});
			params.ctx.logger.info({
				event: "memberships.stripe_webhook.checkout_expired_result",
				details: {
					sessionId,
					outcome: result.outcome,
					...(result.outcome === "skipped"
						? { reason: result.reason }
						: { inviteId: result.inviteId, userId: result.userId }),
				},
			});
			return undefined;
		},
	});
}

async function dispatchSubscriptionSync(params: {
	ctx: StripeWebhookDispatchContext;
	subscription: SubscriptionPayload;
}): Promise<StripeWebhookDispatchResult | undefined> {
	await params.ctx.useCases.syncSubscriptionStatus({
		stripeSubscriptionId: asStripeSubscriptionId(params.subscription.id),
	});
	return undefined;
}

async function dispatchInvoiceSync(params: {
	ctx: StripeWebhookDispatchContext;
	invoice: InvoicePayload;
}): Promise<StripeWebhookDispatchResult | undefined> {
	const subscriptionId = resolveInvoiceSubscriptionId(params.invoice);
	if (!subscriptionId) {
		params.ctx.logger.info({
			event: "memberships.stripe_webhook.invoice_no_subscription",
		});
		return undefined;
	}

	await params.ctx.useCases.syncSubscriptionStatus({
		stripeSubscriptionId: asStripeSubscriptionId(subscriptionId),
	});
	return undefined;
}

function logDisputeCreated(params: {
	ctx: StripeWebhookDispatchContext;
	event: Extract<HandledStripeEvent, { eventType: "charge.dispute.created" }>;
}): void {
	const dispute = params.event.data;
	const chargeId =
		typeof dispute.charge === "string" ? dispute.charge : dispute.charge.id;
	params.ctx.logger.warn({
		event: "memberships.stripe_webhook.dispute_created",
		details: {
			disputeId: dispute.id,
			chargeId,
			reason: dispute.reason,
			amount: dispute.amount,
			currency: dispute.currency,
		},
	});
}

function logDisputeClosed(params: {
	ctx: StripeWebhookDispatchContext;
	event: Extract<HandledStripeEvent, { eventType: "charge.dispute.closed" }>;
}): void {
	const dispute = params.event.data;
	const chargeId =
		typeof dispute.charge === "string" ? dispute.charge : dispute.charge.id;
	params.ctx.logger.warn({
		event: "memberships.stripe_webhook.dispute_closed",
		details: {
			disputeId: dispute.id,
			status: dispute.status,
			chargeId,
		},
	});
}

function logEarlyFraudWarning(params: {
	ctx: StripeWebhookDispatchContext;
	event: Extract<
		HandledStripeEvent,
		{ eventType: "radar.early_fraud_warning.created" }
	>;
}): void {
	const warning = params.event.data;
	const chargeId =
		typeof warning.charge === "string" ? warning.charge : warning.charge.id;
	params.ctx.logger.warn({
		event: "memberships.stripe_webhook.early_fraud_warning",
		details: {
			warningId: warning.id,
			chargeId,
			fraudType: warning.fraud_type,
		},
	});
}

function logReviewOpened(params: {
	ctx: StripeWebhookDispatchContext;
	event: Extract<HandledStripeEvent, { eventType: "review.opened" }>;
}): void {
	const review = params.event.data;
	params.ctx.logger.warn({
		event: "memberships.stripe_webhook.review_opened",
		details: {
			reviewId: review.id,
			reason: review.reason,
		},
	});
}

function logReviewClosed(params: {
	ctx: StripeWebhookDispatchContext;
	event: Extract<HandledStripeEvent, { eventType: "review.closed" }>;
}): void {
	const review = params.event.data;
	params.ctx.logger.warn({
		event: "memberships.stripe_webhook.review_closed",
		details: {
			reviewId: review.id,
			closedReason: review.closed_reason ?? undefined,
		},
	});
}

function logInvoiceUpcoming(params: {
	ctx: StripeWebhookDispatchContext;
	event: Extract<HandledStripeEvent, { eventType: "invoice.upcoming" }>;
}): void {
	const invoice = params.event.data;
	const customerId =
		typeof invoice.customer === "string"
			? invoice.customer
			: invoice.customer?.id;
	params.ctx.logger.info({
		event: "memberships.stripe_webhook.invoice_upcoming",
		details: {
			customerId,
			subscriptionId: resolveInvoiceSubscriptionId(invoice),
		},
	});
}

function logPaymentMethodUpdated(params: {
	ctx: StripeWebhookDispatchContext;
	event: Extract<
		HandledStripeEvent,
		{ eventType: "payment_method.automatically_updated" }
	>;
}): void {
	const pm = params.event.data;
	const customerId =
		typeof pm.customer === "string"
			? pm.customer
			: (pm.customer?.id ?? undefined);
	params.ctx.logger.info({
		event: "memberships.stripe_webhook.payment_method_updated",
		details: {
			paymentMethodId: pm.id,
			type: pm.type,
			customerId,
		},
	});
}

type HandledEventType = HandledStripeEvent["eventType"];

type StripeDispatchHandlerMap = {
	[K in HandledEventType]: (
		ctx: StripeWebhookDispatchContext,
		event: Extract<HandledStripeEvent, { eventType: K }>,
	) => Promise<StripeWebhookDispatchResult | undefined>;
};

const stripeDispatchHandlers: StripeDispatchHandlerMap = {
	"checkout.session.completed": (ctx, event) =>
		dispatchCheckoutCompleted({
			ctx,
			session: event.data,
		}),
	"checkout.session.expired": (ctx, event) =>
		dispatchCheckoutExpired({
			ctx,
			session: event.data,
		}),
	"customer.subscription.created": (ctx, event) =>
		dispatchSubscriptionSync({
			ctx,
			subscription: event.data,
		}),
	"customer.subscription.updated": (ctx, event) =>
		dispatchSubscriptionSync({
			ctx,
			subscription: event.data,
		}),
	"customer.subscription.deleted": (ctx, event) =>
		dispatchSubscriptionSync({
			ctx,
			subscription: event.data,
		}),
	"customer.subscription.trial_will_end": (ctx, event) =>
		dispatchSubscriptionSync({
			ctx,
			subscription: event.data,
		}),
	"invoice.paid": (ctx, event) =>
		dispatchInvoiceSync({
			ctx,
			invoice: event.data,
		}),
	"invoice.payment_failed": (ctx, event) =>
		dispatchInvoiceSync({
			ctx,
			invoice: event.data,
		}),
	"customer.subscription.paused": (ctx, event) =>
		dispatchSubscriptionSync({
			ctx,
			subscription: event.data,
		}),
	"customer.subscription.resumed": (ctx, event) =>
		dispatchSubscriptionSync({
			ctx,
			subscription: event.data,
		}),
	"invoice.payment_action_required": (ctx, event) =>
		dispatchInvoiceSync({
			ctx,
			invoice: event.data,
		}),
	"invoice.finalization_failed": (ctx, event) =>
		dispatchInvoiceSync({
			ctx,
			invoice: event.data,
		}),
	"charge.dispute.created": (ctx, event) => {
		logDisputeCreated({ ctx, event });
		return Promise.resolve(undefined);
	},
	"charge.dispute.closed": (ctx, event) => {
		logDisputeClosed({ ctx, event });
		return Promise.resolve(undefined);
	},
	"radar.early_fraud_warning.created": (ctx, event) => {
		logEarlyFraudWarning({ ctx, event });
		return Promise.resolve(undefined);
	},
	"review.opened": (ctx, event) => {
		logReviewOpened({ ctx, event });
		return Promise.resolve(undefined);
	},
	"review.closed": (ctx, event) => {
		logReviewClosed({ ctx, event });
		return Promise.resolve(undefined);
	},
	"invoice.upcoming": (ctx, event) => {
		logInvoiceUpcoming({ ctx, event });
		return Promise.resolve(undefined);
	},
	"payment_method.automatically_updated": (ctx, event) => {
		logPaymentMethodUpdated({ ctx, event });
		return Promise.resolve(undefined);
	},
};

function dispatchHandledStripeEvent<K extends HandledEventType>(params: {
	ctx: StripeWebhookDispatchContext;
	event: Extract<HandledStripeEvent, { eventType: K }>;
}): Promise<StripeWebhookDispatchResult | undefined> {
	return stripeDispatchHandlers[params.event.eventType](
		params.ctx,
		params.event,
	);
}

export function createStripeEventDispatcher(
	ctx: StripeWebhookDispatchContext,
): (
	event: HandledStripeEvent,
) => Promise<StripeWebhookDispatchResult | undefined> {
	return (event) => dispatchHandledStripeEvent({ ctx, event });
}
