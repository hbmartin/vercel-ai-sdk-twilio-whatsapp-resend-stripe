"use server";

import { requireMembershipUseCases } from "@/app/composition/memberships";
import { PERMISSION_KEYS } from "@/modules/admin";
import type {
	SubscriptionStatus,
	SubscriptionWithUser,
} from "@/modules/memberships";
import { type ActionResult, withAdminAction } from "../auth-utils";

interface ListSubscriptionsParams {
	search?: string;
	status?: SubscriptionStatus;
	limit?: number;
	offset?: number;
}

interface ListSubscriptionsData {
	subscriptions: SubscriptionWithUser[];
	total: number;
}

export async function listSubscriptions(
	params: ListSubscriptionsParams,
): Promise<ActionResult<ListSubscriptionsData>> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.SUBSCRIPTIONS_READ,
			fallbackError: "Failed to list subscriptions",
		},
		async () => {
			const useCases = requireMembershipUseCases();

			return await useCases.listSubscriptions({
				search: params.search,
				status: params.status,
				limit: params.limit ?? 50,
				offset: params.offset ?? 0,
			});
		},
	);
}
