import type { Clock } from "@/modules/kernel/application/ports/clock";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { UserRepository } from "@/modules/users";
import type { InviteId, MembershipInvite } from "../../domain";
import type { InviteRepository } from "../ports/invite-repository";

export namespace RevokeInvite {
	export interface Params {
		inviteId: InviteId;
	}

	export interface Result {
		invite: MembershipInvite | null;
	}
}

export interface RevokeInviteDependencies {
	inviteRepository: InviteRepository;
	userRepository: UserRepository;
	clock: Clock;
	logger?: Logger | undefined;
}

export function createRevokeInvite(dependencies: RevokeInviteDependencies) {
	const { inviteRepository, userRepository, clock } = dependencies;
	const logger =
		dependencies.logger ?? createLogger("memberships.revoke_invite");

	return async function revokeInvite(
		params: RevokeInvite.Params,
	): Promise<RevokeInvite.Result> {
		const { inviteId } = params;

		logger.info({
			event: "memberships.revoke_invite.started",
			details: { inviteId },
		});

		const invite = await inviteRepository.revoke(inviteId, clock.now());

		if (invite) {
			const updateResult = await userRepository.update({
				id: invite.userId,
				status: "revoked",
			});
			if (updateResult.outcome === "not_found") {
				logger.warn({
					event: "memberships.revoke_invite.user_not_found",
					details: { inviteId, userId: invite.userId },
				});
			} else {
				logger.info({
					event: "memberships.revoke_invite.completed",
					details: { inviteId, status: invite.status },
				});
			}
		} else {
			logger.info({
				event: "memberships.revoke_invite.not_found_or_already_revoked",
				details: { inviteId },
			});
		}

		return { invite };
	};
}
