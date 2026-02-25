import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { UserId } from "@/modules/kernel/domain";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { UserRepository } from "@/modules/users";
import type {
	InviteId,
	InviteToken,
	StripeCheckoutSessionId,
} from "../../domain";
import { isInvitePending } from "../../domain";
import type { InviteRepository } from "../ports/invite-repository";
import type {
	MembershipTransactionContext,
	MembershipTransactionRunner,
} from "../ports/membership-transaction-runner";

export namespace ExpireCheckoutSessionInvite {
	export interface Params {
		sessionId: StripeCheckoutSessionId;
		inviteToken: InviteToken;
	}

	export type SkippedReason =
		| "invite_not_found"
		| "session_mismatch"
		| "invite_not_pending"
		| "invite_not_expirable"
		| "user_not_found";

	export type Result =
		| {
				outcome: "expired";
				inviteId: InviteId;
				userId: UserId;
		  }
		| {
				outcome: "skipped";
				reason: SkippedReason;
		  };
}

export interface ExpireCheckoutSessionInviteDependencies {
	inviteRepository: InviteRepository;
	userRepository: UserRepository;
	transactionRunner: MembershipTransactionRunner;
	clock: Clock;
	logger?: Logger | undefined;
}

type CheckoutInvite = Exclude<
	Awaited<ReturnType<InviteRepository["getByToken"]>>,
	null
>;

function getDurationMs(clock: Clock, startedAtMs: number): number {
	return clock.now().getTime() - startedAtMs;
}

function logStarted(params: {
	logger: Logger;
	sessionId: StripeCheckoutSessionId;
}): void {
	params.logger.info({
		event: "memberships.expire_checkout_session_invite.started",
		details: {
			sessionId: params.sessionId,
		},
	});
}

function logSkipped(params: {
	logger: Logger;
	clock: Clock;
	startedAtMs: number;
	reason: ExpireCheckoutSessionInvite.SkippedReason;
	details: Record<string, unknown>;
	level?: "info" | "warn";
}): ExpireCheckoutSessionInvite.Result {
	const entry = {
		event: "memberships.expire_checkout_session_invite.skipped",
		details: {
			...params.details,
			reason: params.reason,
			durationMs: getDurationMs(params.clock, params.startedAtMs),
		},
	};
	if (params.level === "warn") {
		params.logger.warn(entry);
	} else {
		params.logger.info(entry);
	}
	return { outcome: "skipped", reason: params.reason };
}

function logCompleted(params: {
	logger: Logger;
	clock: Clock;
	startedAtMs: number;
	inviteId: InviteId;
	userId: UserId;
	sessionId: StripeCheckoutSessionId;
}): void {
	params.logger.info({
		event: "memberships.expire_checkout_session_invite.completed",
		details: {
			inviteId: params.inviteId,
			userId: params.userId,
			sessionId: params.sessionId,
			durationMs: getDurationMs(params.clock, params.startedAtMs),
		},
	});
}

async function resolveInviteForExpiration(params: {
	dependencies: ExpireCheckoutSessionInviteDependencies;
	logger: Logger;
	startedAtMs: number;
	request: ExpireCheckoutSessionInvite.Params;
}): Promise<
	| { outcome: "ok"; invite: CheckoutInvite }
	| { outcome: "skipped"; result: ExpireCheckoutSessionInvite.Result }
> {
	const invite = await params.dependencies.inviteRepository.getByToken(
		params.request.inviteToken,
	);
	if (!invite) {
		return {
			outcome: "skipped",
			result: logSkipped({
				logger: params.logger,
				clock: params.dependencies.clock,
				startedAtMs: params.startedAtMs,
				reason: "invite_not_found",
				details: {
					sessionId: params.request.sessionId,
				},
			}),
		};
	}

	if (invite.stripeCheckoutSessionId !== params.request.sessionId) {
		return {
			outcome: "skipped",
			result: logSkipped({
				logger: params.logger,
				clock: params.dependencies.clock,
				startedAtMs: params.startedAtMs,
				reason: "session_mismatch",
				details: {
					inviteId: invite.id,
					sessionId: params.request.sessionId,
					existingSessionId: invite.stripeCheckoutSessionId,
				},
			}),
		};
	}

	if (!isInvitePending(invite)) {
		return {
			outcome: "skipped",
			result: logSkipped({
				logger: params.logger,
				clock: params.dependencies.clock,
				startedAtMs: params.startedAtMs,
				reason: "invite_not_pending",
				details: {
					inviteId: invite.id,
					sessionId: params.request.sessionId,
					status: invite.status,
				},
			}),
		};
	}

	return { outcome: "ok", invite };
}

function expireInviteAndUser(params: {
	dependencies: ExpireCheckoutSessionInviteDependencies;
	logger: Logger;
	startedAtMs: number;
	request: ExpireCheckoutSessionInvite.Params;
	invite: CheckoutInvite;
}): Promise<ExpireCheckoutSessionInvite.Result> {
	return params.dependencies.transactionRunner.run(
		async (context: MembershipTransactionContext) => {
			const expiredInvite = await context.inviteRepository.markExpired(
				params.invite.id,
			);
			if (!expiredInvite) {
				return logSkipped({
					logger: params.logger,
					clock: params.dependencies.clock,
					startedAtMs: params.startedAtMs,
					reason: "invite_not_expirable",
					details: {
						inviteId: params.invite.id,
						sessionId: params.request.sessionId,
					},
				});
			}

			const userUpdateResult = await context.userRepository.update({
				id: params.invite.userId,
				status: "expired",
			});
			if (userUpdateResult.outcome === "not_found") {
				return logSkipped({
					logger: params.logger,
					clock: params.dependencies.clock,
					startedAtMs: params.startedAtMs,
					reason: "user_not_found",
					level: "warn",
					details: {
						inviteId: params.invite.id,
						userId: params.invite.userId,
						sessionId: params.request.sessionId,
					},
				});
			}

			logCompleted({
				logger: params.logger,
				clock: params.dependencies.clock,
				startedAtMs: params.startedAtMs,
				inviteId: params.invite.id,
				userId: params.invite.userId,
				sessionId: params.request.sessionId,
			});
			return {
				outcome: "expired" as const,
				inviteId: params.invite.id,
				userId: params.invite.userId,
			};
		},
	);
}

export function createExpireCheckoutSessionInvite(
	dependencies: ExpireCheckoutSessionInviteDependencies,
) {
	const logger =
		dependencies.logger ??
		createLogger("memberships.expire_checkout_session_invite");

	return async function expireCheckoutSessionInvite(
		params: ExpireCheckoutSessionInvite.Params,
	): Promise<ExpireCheckoutSessionInvite.Result> {
		const startedAtMs = dependencies.clock.now().getTime();
		logStarted({ logger, sessionId: params.sessionId });

		const inviteResult = await resolveInviteForExpiration({
			dependencies,
			logger,
			startedAtMs,
			request: params,
		});
		if (inviteResult.outcome === "skipped") {
			return inviteResult.result;
		}

		return expireInviteAndUser({
			dependencies,
			logger,
			startedAtMs,
			request: params,
			invite: inviteResult.invite,
		});
	};
}
