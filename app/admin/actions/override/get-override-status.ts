"use server";

import { getAdminUseCases } from "@/app/composition/admin";
import { PERMISSION_KEYS } from "@/modules/admin";
import type { ChatId } from "@/modules/kernel/domain";
import { withAdminAction } from "../auth-utils";
import type { OverrideStatusResult } from "./contracts";

const adminUseCases = getAdminUseCases();

export async function getOverrideStatus(
	chatId: ChatId,
): Promise<OverrideStatusResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.MESSAGES_READ,
			fallbackError: "Failed to get override status",
		},
		async ({ userId }) => {
			const override = await adminUseCases.getAdminOverrideStatus({
				actorUserId: userId,
				chatId,
			});
			return { override: override ?? null };
		},
	);
}
