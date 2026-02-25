"use server";

import { getEmailStatusUseCases } from "@/app/composition/email";
import { PERMISSION_KEYS } from "@/modules/admin";
import type { EmailStatusSummary } from "@/modules/email";
import { type ActionResult, withAdminAction } from "../auth-utils";

const emailStatusUseCases = getEmailStatusUseCases();

export type GetEmailStatusSummaryResult = ActionResult<{
	summary: EmailStatusSummary;
}>;

export async function getEmailStatusSummary(): Promise<GetEmailStatusSummaryResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.INTRODUCTIONS_READ,
			fallbackError: "Failed to load email status summary",
		},
		async () => {
			const summary = await emailStatusUseCases.getEmailStatusSummary();
			return { summary };
		},
	);
}
