"use server";

import { getUserUseCases } from "@/app/composition/users";
import { PERMISSION_KEYS } from "@/modules/admin";
import type { UserId } from "@/modules/kernel/domain";
import { type ActionResult, withAdminAction } from "../auth-utils";

const userUseCases = getUserUseCases();

export async function resetUserTotp(
	userId: UserId,
): Promise<ActionResult<{ updated: boolean }>> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.USERS_WRITE,
			fallbackError: "Failed to reset TOTP",
		},
		async () => {
			const updated = await userUseCases.resetUserTotp({ userId });
			return { updated };
		},
	);
}
