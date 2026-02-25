import { createLogger, type Logger } from "@/modules/kernel/observability";
import type {
	MembershipSubscriptionId,
	SubscriptionStatus,
} from "../../domain";
import {
	StripeSubscriptionBillingPeriodMissingError,
	StripeSubscriptionCustomerMissingError,
	type StripeSubscriptionId,
} from "../../domain";
import type {
	StripeGateway,
	StripeSubscription,
} from "../ports/stripe-gateway";
import type { SubscriptionRepository } from "../ports/subscription-repository";

export namespace SyncSubscriptionStatus {
	export interface Params {
		stripeSubscriptionId: StripeSubscriptionId;
	}

	export interface PeriodDates {
		currentPeriodStart: Date | null;
		currentPeriodEnd: Date | null;
	}

	export interface Result {
		updated: boolean;
		previousStatus?: SubscriptionStatus | undefined;
		newStatus?: SubscriptionStatus | undefined;
		previousPeriod?: PeriodDates | undefined;
		newPeriod?: PeriodDates | undefined;
	}
}

function datesEqual(a: Date | null, b: Date | null): boolean {
	if (a === null && b === null) {
		return true;
	}
	if (a === null || b === null) {
		return false;
	}
	return a.getTime() === b.getTime();
}

export interface SyncSubscriptionStatusDependencies {
	subscriptionRepository: SubscriptionRepository;
	stripeGateway: StripeGateway;
	logger?: Logger | undefined;
}

interface SyncContext {
	subscriptionRepository: SubscriptionRepository;
	logger: Logger;
	localSubscriptionId: MembershipSubscriptionId;
	stripeSubId: StripeSubscriptionId;
	previousStatus: SubscriptionStatus;
	newStatus: SubscriptionStatus;
	previousPeriod: SyncSubscriptionStatus.PeriodDates;
	newPeriod: SyncSubscriptionStatus.PeriodDates;
	stripeSubscription: StripeSubscription;
}

function buildUpdatedResult(ctx: SyncContext): SyncSubscriptionStatus.Result {
	return {
		updated: true,
		previousStatus: ctx.previousStatus,
		newStatus: ctx.newStatus,
		previousPeriod: ctx.previousPeriod,
		newPeriod: ctx.newPeriod,
	};
}

function buildPeriodDates(params: {
	currentPeriodStart: Date | null;
	currentPeriodEnd: Date | null;
}): SyncSubscriptionStatus.PeriodDates {
	return {
		currentPeriodStart: params.currentPeriodStart,
		currentPeriodEnd: params.currentPeriodEnd,
	};
}

function buildPeriodLogDetails(ctx: SyncContext): Record<string, unknown> {
	return {
		stripeSubscriptionId: ctx.stripeSubId,
		previousPeriodStart: ctx.previousPeriod.currentPeriodStart,
		previousPeriodEnd: ctx.previousPeriod.currentPeriodEnd,
		newPeriodStart: ctx.newPeriod.currentPeriodStart,
		newPeriodEnd: ctx.newPeriod.currentPeriodEnd,
	};
}

async function handlePeriodOnlyChange(
	ctx: SyncContext,
): Promise<SyncSubscriptionStatus.Result> {
	await ctx.subscriptionRepository.update(ctx.localSubscriptionId, {
		currentPeriodStart: ctx.stripeSubscription.currentPeriodStart,
		currentPeriodEnd: ctx.stripeSubscription.currentPeriodEnd,
	});

	ctx.logger.info({
		event: "memberships.sync_subscription.period_updated",
		details: { ...buildPeriodLogDetails(ctx), status: ctx.newStatus },
	});

	return buildUpdatedResult(ctx);
}

async function handleStatusChange(
	ctx: SyncContext,
): Promise<SyncSubscriptionStatus.Result> {
	await ctx.subscriptionRepository.update(ctx.localSubscriptionId, {
		status: ctx.newStatus,
		currentPeriodStart: ctx.stripeSubscription.currentPeriodStart,
		currentPeriodEnd: ctx.stripeSubscription.currentPeriodEnd,
		trialEnd: ctx.stripeSubscription.trialEnd ?? undefined,
		canceledAt: ctx.stripeSubscription.canceledAt ?? undefined,
	});

	ctx.logger.info({
		event: "memberships.sync_subscription.status_updated",
		details: {
			...buildPeriodLogDetails(ctx),
			previousStatus: ctx.previousStatus,
			newStatus: ctx.newStatus,
		},
	});

	return buildUpdatedResult(ctx);
}

function buildSyncContext(params: {
	subscriptionRepository: SubscriptionRepository;
	logger: Logger;
	localSubscriptionId: MembershipSubscriptionId;
	stripeSubId: StripeSubscriptionId;
	previousStatus: SubscriptionStatus;
	newStatus: SubscriptionStatus;
	previousPeriod: SyncSubscriptionStatus.PeriodDates;
	newPeriod: SyncSubscriptionStatus.PeriodDates;
	stripeSubscription: StripeSubscription;
}): SyncContext {
	return {
		subscriptionRepository: params.subscriptionRepository,
		logger: params.logger,
		localSubscriptionId: params.localSubscriptionId,
		stripeSubId: params.stripeSubId,
		previousStatus: params.previousStatus,
		newStatus: params.newStatus,
		previousPeriod: params.previousPeriod,
		newPeriod: params.newPeriod,
		stripeSubscription: params.stripeSubscription,
	};
}

function shouldSkipSync(params: {
	previousStatus: SubscriptionStatus;
	newStatus: SubscriptionStatus;
	previousPeriod: SyncSubscriptionStatus.PeriodDates;
	newPeriod: SyncSubscriptionStatus.PeriodDates;
}): boolean {
	if (params.previousStatus !== params.newStatus) {
		return false;
	}
	return (
		datesEqual(
			params.previousPeriod.currentPeriodStart,
			params.newPeriod.currentPeriodStart,
		) &&
		datesEqual(
			params.previousPeriod.currentPeriodEnd,
			params.newPeriod.currentPeriodEnd,
		)
	);
}

function buildNoChangeResult(params: {
	stripeSubId: StripeSubscriptionId;
	status: SubscriptionStatus;
	logger: Logger;
}): SyncSubscriptionStatus.Result {
	params.logger.info({
		event: "memberships.sync_subscription.no_change",
		details: {
			stripeSubscriptionId: params.stripeSubId,
			status: params.status,
		},
	});
	return {
		updated: false,
		previousStatus: params.status,
		newStatus: params.status,
	};
}

async function loadLocalSubscription(params: {
	subscriptionRepository: SubscriptionRepository;
	stripeSubId: StripeSubscriptionId;
	logger: Logger;
}): Promise<{
	id: MembershipSubscriptionId;
	status: SubscriptionStatus;
	currentPeriodStart: Date | null;
	currentPeriodEnd: Date | null;
} | null> {
	const localSubscription =
		await params.subscriptionRepository.getByStripeSubscriptionId(
			params.stripeSubId,
		);

	if (!localSubscription) {
		params.logger.warn({
			event: "memberships.sync_subscription.subscription_not_found",
			details: { stripeSubscriptionId: params.stripeSubId },
		});
		return null;
	}

	return {
		id: localSubscription.id,
		status: localSubscription.status,
		currentPeriodStart: localSubscription.currentPeriodStart,
		currentPeriodEnd: localSubscription.currentPeriodEnd,
	};
}

async function loadStripeSubscription(params: {
	stripeGateway: StripeGateway;
	stripeSubId: StripeSubscriptionId;
	logger: Logger;
}): Promise<StripeSubscription | null> {
	try {
		const stripeSubscription = await params.stripeGateway.getSubscription(
			params.stripeSubId,
		);
		if (!stripeSubscription) {
			params.logger.error({
				event: "memberships.sync_subscription.stripe_subscription_not_found",
				details: { stripeSubscriptionId: params.stripeSubId },
			});
			return null;
		}
		return stripeSubscription;
	} catch (error) {
		if (
			error instanceof StripeSubscriptionCustomerMissingError ||
			error instanceof StripeSubscriptionBillingPeriodMissingError
		) {
			params.logger.error({
				event: "memberships.sync_subscription.stripe_subscription_data_error",
				error: error.message,
				details: { stripeSubscriptionId: params.stripeSubId },
			});
			return null;
		}
		throw error;
	}
}

export type SyncSubscriptionStatusFn = (
	params: SyncSubscriptionStatus.Params,
) => Promise<SyncSubscriptionStatus.Result>;

export function createSyncSubscriptionStatus(
	dependencies: SyncSubscriptionStatusDependencies,
): SyncSubscriptionStatusFn {
	const { subscriptionRepository, stripeGateway } = dependencies;
	const logger =
		dependencies.logger ?? createLogger("memberships.sync_subscription");

	return async function syncSubscriptionStatus(
		params: SyncSubscriptionStatus.Params,
	): Promise<SyncSubscriptionStatus.Result> {
		const stripeSubId = params.stripeSubscriptionId;

		const localSubscription = await loadLocalSubscription({
			subscriptionRepository,
			stripeSubId,
			logger,
		});
		if (!localSubscription) {
			return { updated: false };
		}

		const stripeSubscription = await loadStripeSubscription({
			stripeGateway,
			stripeSubId,
			logger,
		});
		if (!stripeSubscription) {
			return { updated: false };
		}

		const previousStatus = localSubscription.status;
		const newStatus = stripeSubscription.status;
		const previousPeriod = buildPeriodDates({
			currentPeriodStart: localSubscription.currentPeriodStart,
			currentPeriodEnd: localSubscription.currentPeriodEnd,
		});
		const newPeriod = buildPeriodDates({
			currentPeriodStart: stripeSubscription.currentPeriodStart,
			currentPeriodEnd: stripeSubscription.currentPeriodEnd,
		});

		if (
			shouldSkipSync({
				previousStatus,
				newStatus,
				previousPeriod,
				newPeriod,
			})
		) {
			return buildNoChangeResult({
				stripeSubId,
				status: newStatus,
				logger,
			});
		}

		const ctx = buildSyncContext({
			subscriptionRepository,
			logger,
			localSubscriptionId: localSubscription.id,
			stripeSubId,
			previousStatus,
			newStatus,
			previousPeriod,
			newPeriod,
			stripeSubscription,
		});

		if (previousStatus === newStatus) {
			return handlePeriodOnlyChange(ctx);
		}

		return handleStatusChange(ctx);
	};
}
