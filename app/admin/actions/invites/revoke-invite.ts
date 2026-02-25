"use server";

import { requireMembershipUseCases } from "@/app/composition/memberships";
import { PERMISSION_KEYS } from "@/modules/admin";
import { asInviteId } from "@/modules/memberships";
import { type ActionResult, withAdminAction } from "../auth-utils";
import { invitesActionLogger } from "./logger";

interface RevokeInviteParams {
	inviteId: string;
}

export async function revokeInvite(
	params: RevokeInviteParams,
): Promise<ActionResult<object>> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.INVITES_WRITE,
			fallbackError: "Failed to revoke invite",
		},
		async () => {
			invitesActionLogger.info({
				event: "admin.invite.revoke.started",
				details: { inviteId: params.inviteId },
			});

			const useCases = requireMembershipUseCases();
			await useCases.revokeInvite({
				inviteId: asInviteId(params.inviteId),
			});

			invitesActionLogger.info({
				event: "admin.invite.revoke.completed",
				details: { inviteId: params.inviteId },
			});

			return {};
		},
	);
}
