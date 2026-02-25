"use server";

import {
	type ActionResult,
	withAdminAction,
} from "@/app/admin/actions/auth-utils";
import { getUserUseCases } from "@/app/composition/users";
import { PERMISSION_KEYS } from "@/modules/admin";
import type { FunnelData } from "@/modules/users";

export async function getFunnelData(): Promise<ActionResult<FunnelData>> {
	const result = await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.SUBSCRIPTIONS_READ,
			fallbackError: "Failed to load funnel data",
		},
		() => getUserUseCases().getFunnelData(),
	);

	return result;
}
