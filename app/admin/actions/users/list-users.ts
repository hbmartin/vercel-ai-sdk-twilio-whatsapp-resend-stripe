"use server";

import { getUserUseCases } from "@/app/composition/users";
import { ADMIN_PAGE_SIZE, PERMISSION_KEYS } from "@/modules/admin";
import { withAdminAction } from "../auth-utils";
import type { ListUsersParams, ListUsersResult } from "./contracts";

const userUseCases = getUserUseCases();

export async function listUsers(
	params: ListUsersParams,
): Promise<ListUsersResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.USERS_READ,
			fallbackError: "Failed to list users",
		},
		async () => {
			const page = params.page ?? 1;
			const limit = params.limit ?? ADMIN_PAGE_SIZE;

			return await userUseCases.listUsersPaginated({
				page,
				limit,
				...(params.search && { search: params.search }),
				...(params.kind && { kind: params.kind }),
			});
		},
	);
}
