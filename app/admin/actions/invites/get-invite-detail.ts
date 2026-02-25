"use server";

import { getExternalUserUseCases } from "@/app/composition/external-users";
import { getUserUseCases } from "@/app/composition/users";
import { PERMISSION_KEYS } from "@/modules/admin";
import type { EnrichedExternalProfile } from "@/modules/external-users";
import type { UserId } from "@/modules/kernel/domain";
import { type ActionResult, withAdminAction } from "../auth-utils";
import { invitesActionLogger } from "./logger";

const userUseCases = getUserUseCases();
const externalUserUseCases = getExternalUserUseCases();

export type GetInviteDetailResult = ActionResult<{
	enrichedFields: EnrichedExternalProfile | null;
}>;

export async function getInviteDetail(params: {
	userId: UserId;
}): Promise<GetInviteDetailResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.INVITES_READ,
			fallbackError: "Failed to load invite detail",
		},
		async () => {
			const user = await userUseCases.getUserById({ id: params.userId });
			if (!user) {
				invitesActionLogger.info({
					event: "admin.invites.detail.user_not_found",
					details: { userId: params.userId },
				});
				return { enrichedFields: null };
			}

			if (user.kind !== "external") {
				return { enrichedFields: null };
			}

			const enrichedFields = await externalUserUseCases.getEnrichedProfile({
				externalRef: user.externalRef,
			});

			return { enrichedFields: enrichedFields ?? null };
		},
	);
}
