import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { UserId, UserStatus } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import type { UserRepository } from "@/modules/users";
import type {
	SendPaymentLinkResult,
	StripeCheckoutSessionId,
} from "../../domain";
import type { InviteRepository } from "../ports/invite-repository";
import type { StripeGateway } from "../ports/stripe-gateway";

export type PaymentLinkUser = Exclude<
	Awaited<ReturnType<UserRepository["getById"]>>,
	null
>;

export type PaymentLinkInvite = Exclude<
	Awaited<ReturnType<InviteRepository["getLatestByUserId"]>>,
	null
>;

export interface PaymentLinkCoreDependencies {
	inviteRepository: InviteRepository;
	userRepository: UserRepository;
	clock: Clock;
	baseUrl: string;
	stripeGateway?: StripeGateway | undefined;
	logger?: Logger | undefined;
}

export function failureResult(error?: string): SendPaymentLinkResult {
	return error ? { status: "failure", error } : { status: "failure" };
}

export function isBlockedUserStatus(status: UserStatus): boolean {
	return status === "active" || status === "revoked" || status === "expired";
}

export function getDurationMs(clock: Clock, startedAtMs: number): number {
	return clock.now().getTime() - startedAtMs;
}

export function logPaymentLinkStarted(params: {
	logger: Logger;
	eventPrefix: string;
	userId: UserId;
}): void {
	params.logger.info({
		event: `${params.eventPrefix}.started`,
		details: {
			userId: params.userId,
		},
	});
}

export function logPaymentLinkCompleted(params: {
	logger: Logger;
	clock: Clock;
	eventPrefix: string;
	startedAtMs: number;
	userId: UserId;
	outcome: "success" | "failure";
	reason?: string | undefined;
	inviteId?: string | undefined;
	status?: string | undefined;
}): void {
	params.logger.info({
		event: `${params.eventPrefix}.completed`,
		details: {
			userId: params.userId,
			outcome: params.outcome,
			reason: params.reason,
			inviteId: params.inviteId,
			status: params.status,
			durationMs: getDurationMs(params.clock, params.startedAtMs),
		},
	});
}

export async function updateUserStatusAndFail(params: {
	userRepository: UserRepository;
	userId: UserId;
	status: "active" | "revoked" | "expired";
	error?: string;
}): Promise<SendPaymentLinkResult> {
	await params.userRepository.update({
		id: params.userId,
		status: params.status,
	});
	return failureResult(params.error);
}

export async function validateInviteForPaymentLink(params: {
	dependencies: PaymentLinkCoreDependencies;
	userId: UserId;
	logger: Logger;
	eventPrefix: string;
}): Promise<
	| {
			outcome: "ok";
			invite: PaymentLinkInvite;
	  }
	| { outcome: "failed"; result: SendPaymentLinkResult }
> {
	const invite = await params.dependencies.inviteRepository.getLatestByUserId(
		params.userId,
	);
	if (!invite) {
		params.logger.warn({
			event: `${params.eventPrefix}.invite_not_found`,
			details: {
				userId: params.userId,
			},
		});
		return { outcome: "failed", result: failureResult("invite_not_found") };
	}

	const now = params.dependencies.clock.now();
	if (invite.expiresAt && now > invite.expiresAt) {
		params.logger.warn({
			event: `${params.eventPrefix}.invite_expired`,
			details: {
				userId: params.userId,
				inviteId: invite.id,
				expiresAt: invite.expiresAt,
				now,
			},
		});
		return {
			outcome: "failed",
			result: await updateUserStatusAndFail({
				userRepository: params.dependencies.userRepository,
				userId: params.userId,
				status: "expired",
				error: "invite_expired",
			}),
		};
	}

	if (invite.revokedAt) {
		params.logger.warn({
			event: `${params.eventPrefix}.invite_revoked`,
			details: {
				userId: params.userId,
				inviteId: invite.id,
				revokedAt: invite.revokedAt,
			},
		});
		return {
			outcome: "failed",
			result: await updateUserStatusAndFail({
				userRepository: params.dependencies.userRepository,
				userId: params.userId,
				status: "revoked",
				error: "invite_revoked",
			}),
		};
	}

	if (invite.completedAt) {
		params.logger.warn({
			event: `${params.eventPrefix}.invite_completed`,
			details: {
				userId: params.userId,
				inviteId: invite.id,
				completedAt: invite.completedAt,
			},
		});
		return {
			outcome: "failed",
			result: await updateUserStatusAndFail({
				userRepository: params.dependencies.userRepository,
				userId: params.userId,
				status: "active",
				error: "invite_already_completed",
			}),
		};
	}

	return { outcome: "ok", invite };
}

export async function resolveUserForPaymentLink(params: {
	dependencies: PaymentLinkCoreDependencies;
	logger: Logger;
	eventPrefix: string;
	startedAtMs: number;
	userId: UserId;
}): Promise<
	| {
			outcome: "ok";
			user: PaymentLinkUser;
	  }
	| {
			outcome: "failed";
			result: SendPaymentLinkResult;
	  }
> {
	const user = await params.dependencies.userRepository.getById(params.userId);
	if (!user) {
		params.logger.warn({
			event: `${params.eventPrefix}.user_not_found`,
			details: {
				userId: params.userId,
			},
		});
		logPaymentLinkCompleted({
			logger: params.logger,
			clock: params.dependencies.clock,
			eventPrefix: params.eventPrefix,
			startedAtMs: params.startedAtMs,
			userId: params.userId,
			outcome: "failure",
			reason: "user_not_found",
		});
		return { outcome: "failed", result: failureResult("user_not_found") };
	}

	if (isBlockedUserStatus(user.status)) {
		params.logger.warn({
			event: `${params.eventPrefix}.user_blocked`,
			details: {
				userId: user.id,
				status: user.status,
			},
		});
		logPaymentLinkCompleted({
			logger: params.logger,
			clock: params.dependencies.clock,
			eventPrefix: params.eventPrefix,
			startedAtMs: params.startedAtMs,
			userId: user.id,
			outcome: "failure",
			reason: "user_blocked",
			status: user.status,
		});
		return { outcome: "failed", result: failureResult("user_blocked") };
	}

	return { outcome: "ok", user };
}

export function buildCheckoutUrl(params: {
	baseUrl: string;
	inviteToken: PaymentLinkInvite["token"];
}): string {
	return `${params.baseUrl}/invite/${params.inviteToken}/checkout`;
}

export async function resolveCheckoutUrl(params: {
	stripeGateway: StripeGateway | undefined;
	stripeCheckoutSessionId: StripeCheckoutSessionId | null;
	baseUrl: string;
	inviteToken: PaymentLinkInvite["token"];
	inviteId: PaymentLinkInvite["id"];
	logger: Logger;
	eventPrefix: string;
}): Promise<string> {
	const fallbackUrl = buildCheckoutUrl({
		baseUrl: params.baseUrl,
		inviteToken: params.inviteToken,
	});

	if (!(params.stripeGateway && params.stripeCheckoutSessionId)) {
		params.logger.info({
			event: `${params.eventPrefix}.fallback_checkout_url_generated`,
			details: {
				inviteId: params.inviteId,
				reason: params.stripeGateway
					? "missing_checkout_session_id"
					: "stripe_gateway_unavailable",
				fallbackCheckoutUrl: fallbackUrl,
			},
		});
		return fallbackUrl;
	}

	try {
		const session = await params.stripeGateway.getCheckoutSession(
			params.stripeCheckoutSessionId,
		);

		if (session?.status === "open" && session.url) {
			params.logger.info({
				event: `${params.eventPrefix}.existing_session_reused`,
				details: {
					inviteId: params.inviteId,
					sessionId: params.stripeCheckoutSessionId,
				},
			});
			return session.url;
		}

		params.logger.info({
			event: `${params.eventPrefix}.existing_session_unusable`,
			details: {
				inviteId: params.inviteId,
				sessionId: params.stripeCheckoutSessionId,
				sessionFound: session !== null,
				status: session?.status,
				hasUrl: session?.url !== null && session?.url !== undefined,
				fallbackCheckoutUrl: fallbackUrl,
			},
		});
		return fallbackUrl;
	} catch (error) {
		params.logger.warn({
			event: `${params.eventPrefix}.session_check_failed`,
			details: {
				inviteId: params.inviteId,
				sessionId: params.stripeCheckoutSessionId,
				error: error instanceof Error ? error.message : String(error),
				fallbackCheckoutUrl: fallbackUrl,
			},
		});
		return fallbackUrl;
	}
}

async function acquireSendingStatus(params: {
	dependencies: PaymentLinkCoreDependencies;
	logger: Logger;
	eventPrefix: string;
	startedAtMs: number;
	user: PaymentLinkUser;
	invite: PaymentLinkInvite;
}): Promise<
	{ acquired: true } | { acquired: false; result: SendPaymentLinkResult }
> {
	const transitionResult =
		await params.dependencies.userRepository.updateStatusIfCurrent({
			id: params.user.id,
			newStatus: "payment_link_sending",
			expectedCurrentStatuses: [
				"pre_payment",
				"payment_link_sent",
				"payment_link_sending",
			],
		});
	if (transitionResult.outcome === "not_updated") {
		params.logger.warn({
			event: `${params.eventPrefix}.status_transition_contested`,
			details: {
				userId: params.user.id,
				inviteId: params.invite.id,
			},
		});
		logPaymentLinkCompleted({
			logger: params.logger,
			clock: params.dependencies.clock,
			eventPrefix: params.eventPrefix,
			startedAtMs: params.startedAtMs,
			userId: params.user.id,
			inviteId: params.invite.id,
			outcome: "failure",
			reason: "status_transition_contested",
		});
		return {
			acquired: false,
			result: failureResult("status_transition_contested"),
		};
	}
	return { acquired: true };
}

export interface ResolvedPaymentLinkContext {
	user: PaymentLinkUser;
	invite: PaymentLinkInvite;
	checkoutUrl: string;
}

async function resolvePaymentLinkContext(params: {
	dependencies: PaymentLinkCoreDependencies;
	logger: Logger;
	eventPrefix: string;
	startedAtMs: number;
	userId: UserId;
}): Promise<
	| { outcome: "ok"; context: ResolvedPaymentLinkContext }
	| { outcome: "failed"; result: SendPaymentLinkResult }
> {
	const userResult = await resolveUserForPaymentLink({
		dependencies: params.dependencies,
		logger: params.logger,
		eventPrefix: params.eventPrefix,
		startedAtMs: params.startedAtMs,
		userId: params.userId,
	});
	if (userResult.outcome === "failed") {
		return { outcome: "failed", result: userResult.result };
	}

	const inviteResult = await validateInviteForPaymentLink({
		dependencies: params.dependencies,
		userId: userResult.user.id,
		logger: params.logger,
		eventPrefix: params.eventPrefix,
	});
	if (inviteResult.outcome === "failed") {
		logPaymentLinkCompleted({
			logger: params.logger,
			clock: params.dependencies.clock,
			eventPrefix: params.eventPrefix,
			startedAtMs: params.startedAtMs,
			userId: userResult.user.id,
			outcome: "failure",
			reason: "invite_invalid",
		});
		return { outcome: "failed", result: inviteResult.result };
	}

	const checkoutUrl = await resolveCheckoutUrl({
		stripeGateway: params.dependencies.stripeGateway,
		stripeCheckoutSessionId: inviteResult.invite.stripeCheckoutSessionId,
		baseUrl: params.dependencies.baseUrl,
		inviteToken: inviteResult.invite.token,
		inviteId: inviteResult.invite.id,
		logger: params.logger,
		eventPrefix: params.eventPrefix,
	});

	return {
		outcome: "ok",
		context: {
			user: userResult.user,
			invite: inviteResult.invite,
			checkoutUrl,
		},
	};
}

function handlePaymentLinkInfrastructureError(params: {
	logger: Logger;
	clock: Clock;
	eventPrefix: string;
	startedAtMs: number;
	userId: UserId;
	error: unknown;
}): SendPaymentLinkResult {
	const errorMessage =
		params.error instanceof Error ? params.error.message : String(params.error);
	params.logger.error({
		event: `${params.eventPrefix}.unexpected_infrastructure_error`,
		details: {
			userId: params.userId,
			durationMs: getDurationMs(params.clock, params.startedAtMs),
			error: errorMessage,
		},
	});
	logPaymentLinkCompleted({
		logger: params.logger,
		clock: params.clock,
		eventPrefix: params.eventPrefix,
		startedAtMs: params.startedAtMs,
		userId: params.userId,
		outcome: "failure",
		reason: "infrastructure_error",
	});
	return failureResult(errorMessage);
}

async function commitPostSendStatus(params: {
	dependencies: PaymentLinkCoreDependencies;
	logger: Logger;
	eventPrefix: string;
	userId: PaymentLinkUser["id"];
	inviteId: PaymentLinkInvite["id"];
}): Promise<void> {
	try {
		await params.dependencies.userRepository.update({
			id: params.userId,
			status: "payment_link_sent",
		});
	} catch (statusError) {
		params.logger.warn({
			event: `${params.eventPrefix}.post_send_status_update_failed`,
			details: {
				userId: params.userId,
				inviteId: params.inviteId,
				error:
					statusError instanceof Error
						? statusError.message
						: String(statusError),
			},
		});
	}
}

function startPaymentLinkExecution(params: {
	dependencies: PaymentLinkCoreDependencies;
	logger: Logger;
	eventPrefix: string;
	userId: UserId;
}): number {
	const startedAtMs = params.dependencies.clock.now().getTime();
	logPaymentLinkStarted({
		logger: params.logger,
		eventPrefix: params.eventPrefix,
		userId: params.userId,
	});
	return startedAtMs;
}

async function resolveAcquireAndCommit(params: {
	dependencies: PaymentLinkCoreDependencies;
	logger: Logger;
	eventPrefix: string;
	startedAtMs: number;
	userId: UserId;
	onAcquired?: (
		context: ResolvedPaymentLinkContext & { startedAtMs: number },
	) => Promise<SendPaymentLinkResult | null>;
}): Promise<SendPaymentLinkResult> {
	const resolved = await resolvePaymentLinkContext({
		dependencies: params.dependencies,
		logger: params.logger,
		eventPrefix: params.eventPrefix,
		startedAtMs: params.startedAtMs,
		userId: params.userId,
	});
	if (resolved.outcome === "failed") {
		return resolved.result;
	}

	const { user, invite, checkoutUrl } = resolved.context;

	const transition = await acquireSendingStatus({
		dependencies: params.dependencies,
		logger: params.logger,
		eventPrefix: params.eventPrefix,
		startedAtMs: params.startedAtMs,
		user,
		invite,
	});
	if (!transition.acquired) {
		return transition.result;
	}

	if (params.onAcquired) {
		const earlyResult = await params.onAcquired({
			...resolved.context,
			startedAtMs: params.startedAtMs,
		});
		if (earlyResult !== null) {
			return earlyResult;
		}
	}

	await commitPostSendStatus({
		dependencies: params.dependencies,
		logger: params.logger,
		eventPrefix: params.eventPrefix,
		userId: user.id,
		inviteId: invite.id,
	});

	logPaymentLinkCompleted({
		logger: params.logger,
		clock: params.dependencies.clock,
		eventPrefix: params.eventPrefix,
		startedAtMs: params.startedAtMs,
		userId: user.id,
		inviteId: invite.id,
		outcome: "success",
	});
	params.logger.info({
		event: `${params.eventPrefix}.url_ready_to_send`,
		details: {
			userId: user.id,
			inviteId: invite.id,
			paymentLinkUrl: checkoutUrl,
		},
	});
	return { status: "success", url: checkoutUrl };
}

export async function executePaymentLinkFlow<
	TDeps extends PaymentLinkCoreDependencies,
>(params: {
	dependencies: TDeps;
	logger: Logger;
	eventPrefix: string;
	userId: UserId;
	onAcquired?: (
		context: ResolvedPaymentLinkContext & { startedAtMs: number },
	) => Promise<SendPaymentLinkResult | null>;
}): Promise<SendPaymentLinkResult> {
	const startedAtMs = startPaymentLinkExecution({
		dependencies: params.dependencies,
		logger: params.logger,
		eventPrefix: params.eventPrefix,
		userId: params.userId,
	});

	try {
		return await resolveAcquireAndCommit({
			dependencies: params.dependencies,
			logger: params.logger,
			eventPrefix: params.eventPrefix,
			startedAtMs,
			userId: params.userId,
			onAcquired: params.onAcquired,
		});
	} catch (error) {
		return handlePaymentLinkInfrastructureError({
			logger: params.logger,
			clock: params.dependencies.clock,
			eventPrefix: params.eventPrefix,
			startedAtMs,
			userId: params.userId,
			error,
		});
	}
}
