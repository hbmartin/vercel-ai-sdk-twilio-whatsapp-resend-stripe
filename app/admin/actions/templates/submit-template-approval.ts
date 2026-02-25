"use server";

import { getTemplateUseCases } from "@/app/composition/whatsapp";
import { PERMISSION_KEYS } from "@/modules/admin";
import {
	isContentSid,
	parseContentSid,
	TEMPLATE_CATEGORIES,
	type TemplateCategory,
} from "@/modules/whatsapp";
import { withAdminAction } from "../auth-utils";
import type { SubmitTemplateApprovalResult } from "./contracts";

const templateUseCases = getTemplateUseCases();

export async function submitTemplateApproval(
	sid: string,
	category: TemplateCategory,
): Promise<SubmitTemplateApprovalResult> {
	if (!isContentSid(sid)) {
		return { success: false, error: "Invalid template SID" };
	}

	if (!TEMPLATE_CATEGORIES.includes(category)) {
		return { success: false, error: "Invalid category" };
	}

	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.TEMPLATES_WRITE,
			fallbackError: "Failed to submit template for approval",
		},
		async () => {
			const template = await templateUseCases.submitTemplateApproval({
				sid: parseContentSid(sid),
				category,
			});
			return { template };
		},
	);
}
