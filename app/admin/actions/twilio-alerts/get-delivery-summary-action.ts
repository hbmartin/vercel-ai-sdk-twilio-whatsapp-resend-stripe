"use server";

import { getTwilioAlertsUseCases } from "@/app/composition/whatsapp";
import { PERMISSION_KEYS } from "@/modules/admin";
import { type ActionResult, withAdminAction } from "../auth-utils";

const alertsUseCases = getTwilioAlertsUseCases();

export type GetDeliverySummaryResult = ActionResult<{
	summary: {
		sent: number;
		delivered: number;
		failed: number;
		read: number;
	};
}>;

export async function getDeliverySummary(): Promise<GetDeliverySummaryResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.MESSAGES_READ,
			fallbackError: "Failed to load delivery status summary",
		},
		async () => {
			const summary = await alertsUseCases.getDeliveryStatusSummary();
			return { summary };
		},
	);
}
