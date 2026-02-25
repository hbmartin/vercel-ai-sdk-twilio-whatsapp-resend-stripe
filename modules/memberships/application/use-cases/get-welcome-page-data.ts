import type { Clock } from "@/modules/kernel/application/ports/clock";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { UserRepository } from "@/modules/users";
import type {
	MembershipSubscription,
	MembershipTier,
	StripeSubscriptionId,
} from "../../domain";
import {
	asStripeCheckoutSessionId,
	CheckoutSessionNotFoundError,
	type MembershipTierId,
	type StripeCheckoutSessionId,
	StripeGatewayRequestFailedError,
} from "../../domain";
import type {
	StripeCheckoutSession,
	StripeGateway,
} from "../ports/stripe-gateway";
import type { SubscriptionRepository } from "../ports/subscription-repository";
import type { ProcessCheckoutCompletedFn } from "./process-checkout-completed";
import type { SyncSubscriptionStatusFn } from "./sync-subscription-status";

interface TransientStripeErrorContext {
	error: StripeGatewayRequestFailedError;
	event: string;
	sessionId: StripeCheckoutSessionId;
	logger: Logger;
}

function getStripeStatusCode(
	error: StripeGatewayRequestFailedError,
): number | undefined {
	const statusCode = error.details?.["statusCode"];
	return typeof statusCode === "number" ? statusCode : undefined;
}

function isTransientStripeError(
	error: StripeGatewayRequestFailedError,
): boolean {
	const statusCode = getStripeStatusCode(error);
	return statusCode === 429 || (statusCode !== undefined && statusCode >= 500);
}

function handleTransientStripeError(
	context: TransientStripeErrorContext,
): "processing" {
	if (!isTransientStripeError(context.error)) {
		throw context.error;
	}
	context.logger.error({
		event: context.event,
		error: context.error.message,
		details: { sessionId: context.sessionId },
	});
	return "processing";
}

export namespace GetWelcomePageData {
	export type DeferSync = (fn: () => Promise<void>) => void;

	export interface Params {
		sessionId: string;
		deferSync?: DeferSync | undefined;
	}

	export type Result =
		| { status: "ready"; data: WelcomePageData }
		| { status: "processing" }
		| { status: "error"; error: string };

	export interface WelcomePageData {
		userName: string;
		userEmail: string;
		userPhone: string;
		tierName: string;
		tierBenefits: string[];
		renewalDate: Date | null;
		trialEndDate: Date | null;
		receiptUrl: string | null;
		whatsappQrImageUrl: string | undefined;
		whatsappUrl: string | undefined;
	}
}

export interface GetWelcomePageDataDependencies {
	stripeGateway: StripeGateway;
	subscriptionRepository: SubscriptionRepository;
	userRepository: UserRepository;
	processCheckoutCompleted: ProcessCheckoutCompletedFn;
	syncSubscriptionStatus?: SyncSubscriptionStatusFn | undefined;
	clock: Clock;
	logger?: Logger | undefined;
	getTierById: (tierId: MembershipTierId) => Promise<MembershipTier | null>;
	whatsappQrCodeUrl: string;
	whatsappRedirectUrl: string;
}

type SessionResolution =
	| { status: "processing" }
	| { status: "expired" }
	| { status: "ready"; session: StripeCheckoutSession };

interface WelcomePageContext {
	stripeGateway: StripeGateway;
	subscriptionRepository: SubscriptionRepository;
	userRepository: UserRepository;
	processCheckoutCompleted: ProcessCheckoutCompletedFn;
	syncSubscriptionStatus?: SyncSubscriptionStatusFn | undefined;
	getTierById: (tierId: MembershipTierId) => Promise<MembershipTier | null>;
	whatsappQrCodeUrl: string;
	whatsappRedirectUrl: string;
	logger: Logger;
}

async function resolveCheckoutSession(
	ctx: WelcomePageContext,
	sessionId: StripeCheckoutSessionId,
): Promise<SessionResolution> {
	let session: StripeCheckoutSession | null;
	try {
		session = await ctx.stripeGateway.getCheckoutSession(sessionId);
	} catch (error) {
		if (error instanceof StripeGatewayRequestFailedError) {
			return {
				status: handleTransientStripeError({
					error,
					event: "memberships.get_welcome_page_data.stripe_unavailable",
					sessionId,
					logger: ctx.logger,
				}),
			};
		}
		throw error;
	}

	if (!session) {
		throw new CheckoutSessionNotFoundError(sessionId);
	}
	if (session.status === "complete") {
		return { status: "ready", session };
	}
	return {
		status: session.status === "expired" ? "expired" : "processing",
	};
}

type CheckoutProcessingResult =
	| { outcome: "processing" }
	| { outcome: "failed" }
	| { outcome: "success"; stripeSubscriptionId?: StripeSubscriptionId };

async function runCheckoutProcessing(
	ctx: WelcomePageContext,
	sessionId: StripeCheckoutSessionId,
): Promise<CheckoutProcessingResult> {
	try {
		const processResult = await ctx.processCheckoutCompleted({ sessionId });
		if (!processResult.success) {
			return { outcome: "failed" };
		}
		return {
			outcome: "success",
			stripeSubscriptionId: processResult.stripeSubscriptionId,
		};
	} catch (error) {
		if (error instanceof StripeGatewayRequestFailedError) {
			return {
				outcome: handleTransientStripeError({
					error,
					event: "memberships.get_welcome_page_data.process_checkout_failed",
					sessionId,
					logger: ctx.logger,
				}),
			};
		}
		throw error;
	}
}

async function buildWelcomeData(
	ctx: WelcomePageContext,
	subscription: MembershipSubscription,
): Promise<GetWelcomePageData.WelcomePageData | null> {
	const user = await ctx.userRepository.getById(subscription.userId);
	if (!user) {
		ctx.logger.error({
			event: "memberships.get_welcome_page_data.user_not_found",
			details: { userId: subscription.userId },
		});
		return null;
	}

	const tier = await ctx.getTierById(subscription.tierId);
	if (!tier) {
		ctx.logger.error({
			event: "memberships.get_welcome_page_data.tier_not_found",
			details: { tierId: subscription.tierId },
		});
		return null;
	}

	return {
		userName: user.email.split("@")[0] ?? "Member",
		userEmail: user.email,
		userPhone: user.phone,
		tierName: tier.name,
		tierBenefits: tier.benefits,
		renewalDate: subscription.currentPeriodEnd,
		trialEndDate: subscription.trialEnd,
		receiptUrl: subscription.stripeInvoiceUrl,
		whatsappQrImageUrl: ctx.whatsappQrCodeUrl,
		whatsappUrl: ctx.whatsappRedirectUrl,
	};
}

async function tryBuildWelcomeResult(
	ctx: WelcomePageContext,
	session: StripeCheckoutSession,
): Promise<GetWelcomePageData.Result | null> {
	if (!session.subscriptionId) {
		return null;
	}
	const subscription =
		await ctx.subscriptionRepository.getByStripeSubscriptionId(
			session.subscriptionId,
		);
	if (!subscription) {
		return null;
	}
	const data = await buildWelcomeData(ctx, subscription);
	if (!data) {
		return null;
	}
	return { status: "ready", data };
}

function scheduleDeferredSync(params: {
	ctx: WelcomePageContext;
	stripeSubscriptionId: StripeSubscriptionId;
	deferSync: GetWelcomePageData.DeferSync;
}): void {
	const { syncSubscriptionStatus } = params.ctx;
	if (!syncSubscriptionStatus) {
		return;
	}
	const { stripeSubscriptionId } = params;
	params.deferSync(async () => {
		try {
			await syncSubscriptionStatus({ stripeSubscriptionId });
		} catch (error) {
			params.ctx.logger.warn({
				event:
					"memberships.get_welcome_page_data.deferred_subscription_sync_failed",
				error: error instanceof Error ? error.message : String(error),
				exception: error instanceof Error ? error : undefined,
				details: { stripeSubscriptionId },
			});
		}
	});
}

async function processAndSync(
	ctx: WelcomePageContext,
	params: {
		sessionId: StripeCheckoutSessionId;
		deferSync?: GetWelcomePageData.DeferSync;
	},
): Promise<GetWelcomePageData.Result | null> {
	const checkoutResult = await runCheckoutProcessing(ctx, params.sessionId);
	if (checkoutResult.outcome === "processing") {
		return { status: "processing" };
	}
	if (checkoutResult.outcome === "failed") {
		return { status: "error", error: "Failed to process checkout" };
	}

	if (checkoutResult.stripeSubscriptionId && params.deferSync) {
		scheduleDeferredSync({
			ctx,
			stripeSubscriptionId: checkoutResult.stripeSubscriptionId,
			deferSync: params.deferSync,
		});
	}

	return null;
}

export function createGetWelcomePageData(
	dependencies: GetWelcomePageDataDependencies,
) {
	const ctx: WelcomePageContext = {
		stripeGateway: dependencies.stripeGateway,
		subscriptionRepository: dependencies.subscriptionRepository,
		userRepository: dependencies.userRepository,
		processCheckoutCompleted: dependencies.processCheckoutCompleted,
		syncSubscriptionStatus: dependencies.syncSubscriptionStatus,
		getTierById: dependencies.getTierById,
		whatsappQrCodeUrl: dependencies.whatsappQrCodeUrl,
		whatsappRedirectUrl: dependencies.whatsappRedirectUrl,
		logger:
			dependencies.logger ?? createLogger("memberships.get_welcome_page_data"),
	};

	return async function getWelcomePageData(
		params: GetWelcomePageData.Params,
	): Promise<GetWelcomePageData.Result> {
		const sessionId = asStripeCheckoutSessionId(params.sessionId);

		const resolution = await resolveCheckoutSession(ctx, sessionId);
		if (resolution.status === "processing") {
			return { status: "processing" };
		}
		if (resolution.status === "expired") {
			return { status: "error", error: "Checkout session expired" };
		}

		const existingResult = await tryBuildWelcomeResult(ctx, resolution.session);
		if (existingResult) {
			return existingResult;
		}

		ctx.logger.info({
			event: "memberships.get_welcome_page_data.processing_checkout",
			details: { sessionId },
		});

		const earlyResult = await processAndSync(ctx, {
			sessionId,
			deferSync: params.deferSync,
		});
		if (earlyResult) {
			return earlyResult;
		}

		const processedResult = await tryBuildWelcomeResult(
			ctx,
			resolution.session,
		);
		return processedResult ?? { status: "processing" };
	};
}
