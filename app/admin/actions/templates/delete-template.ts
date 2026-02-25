"use server";

import { getTemplateUseCases } from "@/app/composition/whatsapp";
import { PERMISSION_KEYS } from "@/modules/admin";
import { isContentSid, parseContentSid } from "@/modules/whatsapp";
import { withAdminAction } from "../auth-utils";
import type { DeleteTemplateResult } from "./contracts";

const templateUseCases = getTemplateUseCases();

export async function deleteTemplate(
	sid: string,
): Promise<DeleteTemplateResult> {
	if (!isContentSid(sid)) {
		return { success: false, error: "Invalid template SID" };
	}

	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.TEMPLATES_WRITE,
			fallbackError: "Failed to delete template",
		},
		async () => {
			await templateUseCases.deleteTemplate({
				sid: parseContentSid(sid),
			});
		},
	);
}
