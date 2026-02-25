"use server";

import { getUserUseCases } from "@/app/composition/users";
import { PERMISSION_KEYS } from "@/modules/admin";
import { TEMPLATE_LIMITS } from "@/modules/whatsapp/config";
import { withAdminAction } from "../auth-utils";
import type { ListUsersForTemplateSendResult } from "./contracts";

const userUseCases = getUserUseCases();

const MAX_USERS_FOR_TEMPLATE_SEND = TEMPLATE_LIMITS.maxBulkRecipients;

export async function listUsersForTemplateSend(): Promise<ListUsersForTemplateSendResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.TEMPLATES_WRITE,
			fallbackError: "Failed to list users for template send",
		},
		async () => {
			const result = await userUseCases.listUsersPaginated({
				page: 1,
				limit: MAX_USERS_FOR_TEMPLATE_SEND,
			});

			return {
				users: result.users.map((u) => ({
					id: u.id,
					email: u.email,
					phone: u.phone,
				})),
			};
		},
	);
}
