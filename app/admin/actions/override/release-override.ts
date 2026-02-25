"use server";

import { getAdminUseCases } from "@/app/composition/admin";
import {
	AdminOverrideReleaseFailedError,
	PERMISSION_KEYS,
} from "@/modules/admin";
import type { ChatId } from "@/modules/kernel/domain";
import { withAdminAction } from "../auth-utils";
import type { OverrideResult } from "./contracts";

const adminUseCases = getAdminUseCases();

export async function releaseOverride(chatId: ChatId): Promise<OverrideResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.MESSAGES_WRITE,
			fallbackError: "Failed to release override",
		},
		async ({ userId }) => {
			const result = await adminUseCases.releaseAdminOverride({
				adminId: userId,
				chatId,
			});
			if (!result.released) {
				throw new AdminOverrideReleaseFailedError(chatId);
			}
			return { override: null };
		},
	);
}
