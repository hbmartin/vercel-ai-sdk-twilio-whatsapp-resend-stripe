import { normalizedEmailSchema } from "@/modules/kernel";
import type { Logger } from "@/modules/kernel/observability";
import {
	ActiveSubscriptionExistsError,
	type MembershipInviteWithToken,
} from "../../../domain";
import type { SubscriptionRepository } from "../../ports/subscription-repository";

interface AssertInviteCheckoutEligibilityParams {
	invite: MembershipInviteWithToken;
	subscriptionRepository: SubscriptionRepository;
	logger: Logger;
}

export async function assertInviteCheckoutEligibility(
	params: AssertInviteCheckoutEligibilityParams,
): Promise<void> {
	const normalizedEmail = normalizedEmailSchema.parse(params.invite.email);
	const existingSubscription =
		await params.subscriptionRepository.getActiveByEmail(normalizedEmail);

	if (!existingSubscription) {
		return;
	}

	params.logger.info({
		event: "memberships.checkout_eligibility.active_subscription_exists",
		details: {
			inviteId: params.invite.id,
			email: normalizedEmail,
		},
	});
	throw new ActiveSubscriptionExistsError(params.invite.email);
}
