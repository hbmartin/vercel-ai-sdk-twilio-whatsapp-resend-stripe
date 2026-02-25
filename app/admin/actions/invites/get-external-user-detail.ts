"use server";

import { getExternalUserUseCases } from "@/app/composition/external-users";
import { PERMISSION_KEYS } from "@/modules/admin";
import type { EnrichedExternalProfile } from "@/modules/external-users";
import type { ExternalRef } from "@/modules/users/domain";
import { type ActionResult, withAdminAction } from "../auth-utils";

const externalUserUseCases = getExternalUserUseCases();

export type GetExternalUserDetailResult = ActionResult<{
	enrichedFields: EnrichedExternalProfile | null;
}>;

export async function getExternalUserDetail(params: {
	externalRef: ExternalRef;
}): Promise<GetExternalUserDetailResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.INVITES_READ,
			fallbackError: "Failed to load external user detail",
		},
		async () => {
			const enrichedFields = await externalUserUseCases.getEnrichedProfile({
				externalRef: params.externalRef,
			});
			return { enrichedFields: enrichedFields ?? null };
		},
	);
}
