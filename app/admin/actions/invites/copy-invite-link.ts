"use server";

import { PERMISSION_KEYS } from "@/modules/admin";
import { getAppUrl } from "@/modules/kernel/config/app-url";
import { type ActionResult, withAdminAction } from "../auth-utils";
import { invitesActionLogger } from "./logger";

interface CopyInviteLinkParams {
	token: string;
}

interface CopyInviteLinkData {
	url: string;
}

export async function copyInviteLink(
	params: CopyInviteLinkParams,
): Promise<ActionResult<CopyInviteLinkData>> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.INVITES_READ,
			fallbackError: "Failed to generate invite link",
		},
		() => {
			invitesActionLogger.info({ event: "admin.invite.copy_link" });

			const baseUrl = getAppUrl();
			const url = `${baseUrl}/invite/${params.token}`;

			return { url };
		},
	);
}
