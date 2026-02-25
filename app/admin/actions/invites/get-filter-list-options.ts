"use server";

import { getExternalUserUseCases } from "@/app/composition/external-users";
import { PERMISSION_KEYS } from "@/modules/admin";
import type { FilterListOptions } from "@/modules/external-users";
import { type ActionResult, withAdminAction } from "../auth-utils";
import { invitesActionLogger } from "./logger";

interface GetFilterListOptionsData {
	filterListOptions: FilterListOptions | undefined;
}

export async function getFilterListOptions(): Promise<
	ActionResult<GetFilterListOptionsData>
> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.INVITES_READ,
			fallbackError: "Failed to get filter list options",
		},
		async () => {
			invitesActionLogger.info({
				event: "admin.filter_list_options.fetch.started",
			});

			const externalUserUseCases = getExternalUserUseCases();
			const filterListOptions =
				await externalUserUseCases.getFilterListOptions();

			invitesActionLogger.info({
				event: "admin.filter_list_options.fetch.completed",
				details: { hasOptions: filterListOptions !== undefined },
			});

			return { filterListOptions };
		},
	);
}
