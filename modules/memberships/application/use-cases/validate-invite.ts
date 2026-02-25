import type { Clock } from "@/modules/kernel/application/ports/clock";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { UserRepository } from "@/modules/users";
import type {
	InviteToken,
	MembershipInvite,
	MembershipTier,
} from "../../domain";
import {
	assertCanUseInvite,
	InviteNotFoundError,
	isInvitePending,
	resolveEffectiveTrialDays,
} from "../../domain";
import type { InviteRepository } from "../ports/invite-repository";
import type { SubscriptionRepository } from "../ports/subscription-repository";
import { assertInviteCheckoutEligibility } from "../services/checkout-session/assert-invite-checkout-eligibility";

export namespace ValidateInvite {
	export interface Params {
		token: InviteToken;
	}

	export interface Result {
		invite: MembershipInvite;
		availableTiers: MembershipTier[];
	}
}

export interface ValidateInviteDependencies {
	inviteRepository: InviteRepository;
	subscriptionRepository: SubscriptionRepository;
	userRepository: UserRepository;
	clock: Clock;
	getAvailableTiers: () => Promise<MembershipTier[]>;
	logger?: Logger | undefined;
}

export function createValidateInvite(dependencies: ValidateInviteDependencies) {
	const {
		inviteRepository,
		subscriptionRepository,
		userRepository,
		clock,
		getAvailableTiers,
	} = dependencies;
	const logger =
		dependencies.logger ?? createLogger("memberships.validate_invite");

	return async function validateInvite(
		params: ValidateInvite.Params,
	): Promise<ValidateInvite.Result> {
		const { token } = params;
		const now = clock.now();

		logger.info({
			event: "memberships.validate_invite.started",
			details: { token },
		});

		const invite = await inviteRepository.getByToken(token);
		if (!invite) {
			logger.info({
				event: "memberships.validate_invite.invite_not_found",
				details: { token },
			});
			throw new InviteNotFoundError(token);
		}

		if (invite.expiresAt && now > invite.expiresAt && isInvitePending(invite)) {
			await userRepository.update({
				id: invite.userId,
				status: "expired",
			});
		}

		assertCanUseInvite(invite, token, now);

		await assertInviteCheckoutEligibility({
			invite,
			subscriptionRepository,
			logger,
		});

		const availableTiers = (await getAvailableTiers()).map((tier) => ({
			...tier,
			trialDays: resolveEffectiveTrialDays(invite, tier.trialDays),
		}));

		logger.info({
			event: "memberships.validate_invite.completed",
			details: { inviteId: invite.id, tiersCount: availableTiers.length },
		});

		return {
			invite,
			availableTiers,
		};
	};
}
