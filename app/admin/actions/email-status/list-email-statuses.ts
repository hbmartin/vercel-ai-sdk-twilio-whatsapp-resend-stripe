"use server";

import { getEmailStatusUseCases } from "@/app/composition/email";
import { PERMISSION_KEYS } from "@/modules/admin";
import type { EmailStatus, EmailStatusRecord } from "@/modules/email";
import { type ActionResult, withAdminAction } from "../auth-utils";

const emailStatusUseCases = getEmailStatusUseCases();

export type ListEmailStatusesResult = ActionResult<{
	records: EmailStatusRecord[];
}>;

export async function listEmailStatuses(params?: {
	limit?: number;
	status?: EmailStatus;
}): Promise<ListEmailStatusesResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.INTRODUCTIONS_READ,
			fallbackError: "Failed to load email statuses",
		},
		async () => {
			const limit = params?.limit ?? 50;
			const records = await emailStatusUseCases.listRecentEmailStatuses({
				limit,
				status: params?.status,
			});
			return { records };
		},
	);
}
