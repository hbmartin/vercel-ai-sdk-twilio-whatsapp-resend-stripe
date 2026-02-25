"use server";

import { requireMembershipUseCases } from "@/app/composition/memberships";
import { PERMISSION_KEYS } from "@/modules/admin";
import type {
	InviteStatus,
	MembershipInviteListItem,
} from "@/modules/memberships";
import { type ActionResult, withAdminAction } from "../auth-utils";
import { invitesActionLogger } from "./logger";

interface ListInvitesParams {
	search?: string;
	status?: InviteStatus;
	limit?: number;
	offset?: number;
}

interface ListInvitesData {
	invites: MembershipInviteListItem[];
	total: number;
}

export async function listInvites(
	params: ListInvitesParams,
): Promise<ActionResult<ListInvitesData>> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.INVITES_READ,
			fallbackError: "Failed to list invites",
		},
		async () => {
			invitesActionLogger.info({
				event: "admin.invites.list.started",
				details: {
					search: params.search,
					status: params.status,
					limit: params.limit ?? 50,
					offset: params.offset ?? 0,
				},
			});

			const useCases = requireMembershipUseCases();

			const result = await useCases.listInvites({
				search: params.search,
				status: params.status,
				limit: params.limit ?? 50,
				offset: params.offset ?? 0,
			});

			invitesActionLogger.info({
				event: "admin.invites.list.completed",
				details: { total: result.total, returned: result.invites.length },
			});

			return result;
		},
	);
}
