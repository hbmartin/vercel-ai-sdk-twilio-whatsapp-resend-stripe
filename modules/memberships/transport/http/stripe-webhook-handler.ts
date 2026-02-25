import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { NotificationGateway } from "@/modules/notifications";
import type { StripeEventRepository } from "../../application/ports/stripe-event-repository";
import type { StripeGateway } from "../../application/ports/stripe-gateway";
import {
	createProcessStripeWebhookEvent,
	type DeferredSubscriptionSync,
	type StripeWebhookNotification,
} from "../../application/use-cases/process-stripe-webhook-event";
import type { MembershipUseCases } from "../../factory";

export interface StripeWebhookHandlerDependencies {
	stripeGateway: StripeGateway;
	stripeEventRepository: StripeEventRepository;
	useCases: MembershipUseCases;
	notificationGateway?: NotificationGateway;
	logger?: Logger;
}

export interface StripeWebhookHandlerParams {
	rawBody: string | Buffer;
	signature: string;
	runInBackground: <T>(fn: () => Promise<T>) => void;
	defer: (fn: () => void | Promise<void>) => void;
}

interface StripeWebhookContext {
	stripeGateway: StripeGateway;
	processStripeWebhookEvent: ReturnType<typeof createProcessStripeWebhookEvent>;
	syncSubscriptionStatus: MembershipUseCases["syncSubscriptionStatus"];
	notificationGateway: NotificationGateway | undefined;
	logger: Logger;
}

function verifyWebhookSignature(
	ctx: StripeWebhookContext,
	rawBody: string | Buffer,
	signature: string,
): ReturnType<StripeGateway["verifyWebhookSignature"]> | Response {
	try {
		return ctx.stripeGateway.verifyWebhookSignature(rawBody, signature);
	} catch (error) {
		ctx.logger.error({
			event: "memberships.stripe_webhook.signature_verification_failed",
			error: error instanceof Error ? error.message : String(error),
		});
		return new Response("Invalid signature", { status: 400 });
	}
}

async function sendNotification(
	ctx: StripeWebhookContext,
	notification: StripeWebhookNotification,
): Promise<void> {
	if (!ctx.notificationGateway) {
		return;
	}

	try {
		await ctx.notificationGateway.sendAdminAlert({
			title: notification.title,
			message: notification.message,
		});
	} catch (notifyError) {
		ctx.logger.warn({
			event: "memberships.stripe_webhook.notification_failed",
			error:
				notifyError instanceof Error
					? notifyError.message
					: String(notifyError),
			details: {
				eventId: notification.eventId,
				eventType: notification.eventType,
			},
		});
	}
}

async function executeDeferredSubscriptionSync(
	ctx: StripeWebhookContext,
	sync: DeferredSubscriptionSync,
): Promise<void> {
	try {
		await ctx.syncSubscriptionStatus({
			stripeSubscriptionId: sync.stripeSubscriptionId,
		});
	} catch (error) {
		ctx.logger.warn({
			event: "memberships.stripe_webhook.deferred_subscription_sync_failed",
			error: error instanceof Error ? error.message : String(error),
			details: { stripeSubscriptionId: sync.stripeSubscriptionId },
		});
	}
}

function sendNotificationInBackground(params: {
	stripeParams: StripeWebhookHandlerParams;
	ctx: StripeWebhookContext;
	notification: StripeWebhookNotification;
}): void {
	params.stripeParams.defer(() =>
		params.stripeParams.runInBackground(() =>
			sendNotification(params.ctx, params.notification),
		),
	);
}

function createVerifyAndDispatchStripeEvent(
	ctx: StripeWebhookContext,
): (params: StripeWebhookHandlerParams) => Promise<Response> {
	return async function verifyAndDispatchStripeEvent(
		params: StripeWebhookHandlerParams,
	): Promise<Response> {
		const verifyResult = verifyWebhookSignature(
			ctx,
			params.rawBody,
			params.signature,
		);
		if (verifyResult instanceof Response) {
			return verifyResult;
		}

		const processingResult = await ctx.processStripeWebhookEvent({
			event: verifyResult.event,
		});
		if (processingResult.ack === "ok" && processingResult.deferredSync) {
			const { deferredSync } = processingResult;
			params.defer(() =>
				params.runInBackground(() =>
					executeDeferredSubscriptionSync(ctx, deferredSync),
				),
			);
		}
		if (processingResult.notification) {
			sendNotificationInBackground({
				stripeParams: params,
				ctx,
				notification: processingResult.notification,
			});
		}

		if (processingResult.ack === "retry") {
			return new Response("Service Unavailable", { status: 503 });
		}
		return new Response("OK", { status: 200 });
	};
}

export function createStripeWebhookHandler(
	dependencies: StripeWebhookHandlerDependencies,
) {
	const logger =
		dependencies.logger ?? createLogger("memberships.stripe_webhook");
	const processStripeWebhookEvent = createProcessStripeWebhookEvent({
		stripeEventRepository: dependencies.stripeEventRepository,
		useCases: dependencies.useCases,
		logger,
	});
	const ctx: StripeWebhookContext = {
		stripeGateway: dependencies.stripeGateway,
		processStripeWebhookEvent,
		syncSubscriptionStatus: dependencies.useCases.syncSubscriptionStatus,
		notificationGateway: dependencies.notificationGateway,
		logger,
	};
	return createVerifyAndDispatchStripeEvent(ctx);
}
