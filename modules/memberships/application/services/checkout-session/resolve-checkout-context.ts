import type {
	InviteToken,
	MembershipInviteWithToken,
	MembershipTier,
	MembershipTierId,
} from "../../../domain";
import {
	assertCanUseInvite,
	InvalidTierError,
	InviteNotFoundError,
} from "../../../domain";
import type { InviteRepository } from "../../ports/invite-repository";

interface GetInviteForCheckoutParams {
	inviteRepository: InviteRepository;
	token: InviteToken;
	now: Date;
}

export async function getInviteForCheckout(
	params: GetInviteForCheckoutParams,
): Promise<MembershipInviteWithToken> {
	const { inviteRepository, token, now } = params;
	const invite = await inviteRepository.getByToken(token);
	if (!invite) {
		throw new InviteNotFoundError(token);
	}

	assertCanUseInvite(invite, token, now);
	return invite;
}

interface GetTierForCheckoutParams {
	getTierById: (tierId: MembershipTierId) => Promise<MembershipTier | null>;
	tierId: MembershipTierId;
}

export async function getTierForCheckout(
	params: GetTierForCheckoutParams,
): Promise<MembershipTier> {
	const { getTierById, tierId } = params;
	const tier = await getTierById(tierId);
	if (!tier) {
		throw new InvalidTierError(tierId);
	}
	return tier;
}
