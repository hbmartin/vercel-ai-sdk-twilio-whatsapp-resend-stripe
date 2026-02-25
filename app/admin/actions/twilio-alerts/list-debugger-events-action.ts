"use server";

import { getTwilioAlertsUseCases } from "@/app/composition/whatsapp";
import { PERMISSION_KEYS } from "@/modules/admin";
import type { TwilioDebuggerEvent } from "@/modules/whatsapp";
import { type ActionResult, withAdminAction } from "../auth-utils";

const alertsUseCases = getTwilioAlertsUseCases();

export type ListDebuggerEventsResult = ActionResult<{
	events: TwilioDebuggerEvent[];
}>;

export async function listDebuggerEvents(params?: {
	limit?: number | undefined;
}): Promise<ListDebuggerEventsResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.MESSAGES_READ,
			fallbackError: "Failed to load debugger events",
		},
		async () => {
			const limit = params?.limit ?? 50;
			const result = await alertsUseCases.listDebuggerEvents({ limit });
			return { events: result.events };
		},
	);
}
