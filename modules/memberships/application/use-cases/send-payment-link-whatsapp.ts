import { brandName as configuredBrandName } from "@/modules/branding";
import type { UserId, UserStatus } from "@/modules/kernel/domain";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { UserRepository } from "@/modules/users";
import {
	DEFAULT_CHECKOUT_SESSION_EXPIRY_HOURS,
	DEFAULT_TRIAL_DAYS,
	MAX_CHECKOUT_SESSION_EXPIRY_HOURS,
} from "../../config/defaults";
import type { SendPaymentLinkResult } from "../../domain";
import type { InviteRepository } from "../ports/invite-repository";
import type { MembershipMessenger } from "../ports/membership-messenger";
import type { StripeGateway } from "../ports/stripe-gateway";
import {
	executePaymentLinkFlow,
	failureResult,
	getDurationMs,
	logPaymentLinkCompleted,
	type PaymentLinkInvite,
	type PaymentLinkUser,
} from "./payment-link-shared";

const EVENT_PREFIX = "memberships.send_payment_link_whatsapp";

export namespace SendPaymentLinkWhatsApp {
	export interface Params {
		userId: UserId;
	}

	export type Result = SendPaymentLinkResult;
}

export interface SendPaymentLinkWhatsAppDependencies {
	inviteRepository: InviteRepository;
	userRepository: UserRepository;
	messenger: MembershipMessenger;
	clock: { now: () => Date };
	baseUrl: string;
	brandName?: string | undefined;
	trialDays?: number | undefined;
	checkoutSessionExpiryHours?: number | undefined;
	stripeGateway?: StripeGateway | undefined;
	logger?: Logger | undefined;
}

function resolveStatusAfterSendFailure(params: {
	previousStatus: UserStatus;
}): UserStatus {
	if (params.previousStatus === "payment_link_sending") {
		return "pre_payment";
	}

	return params.previousStatus;
}

async function rollbackUserStatusAfterSendFailure(params: {
	userRepository: UserRepository;
	logger: Logger;
	userId: UserId;
	inviteId: string;
	previousStatus: UserStatus;
}): Promise<void> {
	const rollbackStatus = resolveStatusAfterSendFailure({
		previousStatus: params.previousStatus,
	});

	try {
		await params.userRepository.update({
			id: params.userId,
			status: rollbackStatus,
		});
	} catch (rollbackError) {
		params.logger.warn({
			event: `${EVENT_PREFIX}.status_rollback_failed`,
			details: {
				userId: params.userId,
				inviteId: params.inviteId,
				rollbackStatus,
				error:
					rollbackError instanceof Error
						? rollbackError.message
						: String(rollbackError),
			},
		});
	}
}

function resolvePositiveIntegerOrFallback(
	value: number | undefined,
	fallback: number,
): number {
	if (value === undefined) {
		return fallback;
	}
	const normalized = Math.floor(value);
	return normalized > 0 ? normalized : fallback;
}

function resolveTrialDays(value: number | undefined): number {
	if (value === undefined) {
		return DEFAULT_TRIAL_DAYS;
	}
	const normalized = Math.floor(value);
	return normalized >= 0 ? normalized : DEFAULT_TRIAL_DAYS;
}

function buildPaymentLinkMessage(params: {
	checkoutUrl: string;
	brandName: string | undefined;
	trialDays: number;
	checkoutSessionExpiryHours: number;
}): string {
	const brandLabel = params.brandName ?? "our membership";
	const trialLine =
		params.trialDays > 0
			? `Start your ${params.trialDays}-day free access pass: ${params.checkoutUrl}`
			: `Get started here: ${params.checkoutUrl}`;
	return (
		`You are invited to join ${brandLabel}. ` +
		`${trialLine}\n\n` +
		`For security, each checkout session expires in ${params.checkoutSessionExpiryHours} hours. ` +
		"If it expires, open this same link again while your invite is still active. " +
		"Reply here if you need help."
	);
}

function resolveCheckoutSessionExpiryHours(value: number | undefined): number {
	const resolved = resolvePositiveIntegerOrFallback(
		value,
		DEFAULT_CHECKOUT_SESSION_EXPIRY_HOURS,
	);
	return Math.min(MAX_CHECKOUT_SESSION_EXPIRY_HOURS, resolved);
}

async function sendPaymentLinkWhatsAppMessage(params: {
	dependencies: SendPaymentLinkWhatsAppDependencies;
	logger: Logger;
	user: PaymentLinkUser;
	invite: PaymentLinkInvite;
	checkoutUrl: string;
}): Promise<void> {
	const message = buildPaymentLinkMessage({
		checkoutUrl: params.checkoutUrl,
		brandName: params.dependencies.brandName ?? configuredBrandName,
		trialDays: resolveTrialDays(
			params.invite.trialDaysOverride ?? params.dependencies.trialDays,
		),
		checkoutSessionExpiryHours: resolveCheckoutSessionExpiryHours(
			params.dependencies.checkoutSessionExpiryHours,
		),
	});
	params.logger.info({
		event: `${EVENT_PREFIX}.send_attempt_started`,
		details: {
			userId: params.user.id,
			inviteId: params.invite.id,
		},
	});
	await params.dependencies.messenger.sendMessage({
		to: params.invite.phone,
		response: message,
	});
}

async function attemptWhatsAppSend(params: {
	dependencies: SendPaymentLinkWhatsAppDependencies;
	logger: Logger;
	startedAtMs: number;
	user: PaymentLinkUser;
	invite: PaymentLinkInvite;
	checkoutUrl: string;
}): Promise<SendPaymentLinkWhatsApp.Result | null> {
	try {
		await sendPaymentLinkWhatsAppMessage(params);
		params.logger.info({
			event: `${EVENT_PREFIX}.send_attempt_succeeded`,
			details: {
				userId: params.user.id,
				inviteId: params.invite.id,
			},
		});
		return null;
	} catch (error) {
		const errorMessage = error instanceof Error ? error.message : String(error);
		params.logger.error({
			event: `${EVENT_PREFIX}.failed`,
			details: {
				userId: params.user.id,
				inviteId: params.invite.id,
				durationMs: getDurationMs(
					params.dependencies.clock,
					params.startedAtMs,
				),
				error: errorMessage,
			},
		});
		await rollbackUserStatusAfterSendFailure({
			userRepository: params.dependencies.userRepository,
			logger: params.logger,
			userId: params.user.id,
			inviteId: params.invite.id,
			previousStatus: params.user.status,
		});
		logPaymentLinkCompleted({
			logger: params.logger,
			clock: params.dependencies.clock,
			eventPrefix: EVENT_PREFIX,
			startedAtMs: params.startedAtMs,
			userId: params.user.id,
			inviteId: params.invite.id,
			outcome: "failure",
			reason: "send_failed",
		});
		return failureResult(errorMessage);
	}
}

export function createSendPaymentLinkWhatsApp(
	dependencies: SendPaymentLinkWhatsAppDependencies,
) {
	const logger =
		dependencies.logger ??
		createLogger("memberships.send_payment_link_whatsapp");

	return function sendPaymentLinkWhatsApp(
		params: SendPaymentLinkWhatsApp.Params,
	): Promise<SendPaymentLinkWhatsApp.Result> {
		return executePaymentLinkFlow({
			dependencies,
			logger,
			eventPrefix: EVENT_PREFIX,
			userId: params.userId,
			onAcquired: (context) =>
				attemptWhatsAppSend({
					dependencies,
					logger,
					startedAtMs: context.startedAtMs,
					user: context.user,
					invite: context.invite,
					checkoutUrl: context.checkoutUrl,
				}),
		});
	};
}
