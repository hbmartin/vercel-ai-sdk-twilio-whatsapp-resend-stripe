"use server";

import { getTemplateUseCases } from "@/app/composition/whatsapp";
import { PERMISSION_KEYS } from "@/modules/admin";
import { isContentSid, parseContentSid } from "@/modules/whatsapp";
import { withAdminAction } from "../auth-utils";
import type { GetTemplateResult } from "./contracts";

const templateUseCases = getTemplateUseCases();

export async function getTemplate(sid: string): Promise<GetTemplateResult> {
	if (!isContentSid(sid)) {
		return { success: false, error: "Invalid template SID" };
	}

	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.TEMPLATES_READ,
			fallbackError: "Failed to get template",
		},
		async () => {
			const template = await templateUseCases.getTemplate({
				sid: parseContentSid(sid),
			});
			return { template };
		},
	);
}
