"use server";

import { getTemplateUseCases } from "@/app/composition/whatsapp";
import { PERMISSION_KEYS } from "@/modules/admin";
import { withAdminAction } from "../auth-utils";
import type { ListApprovedTemplatesResult } from "./contracts";

const templateUseCases = getTemplateUseCases();

export async function listApprovedTemplates(): Promise<ListApprovedTemplatesResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.TEMPLATES_READ,
			fallbackError: "Failed to list approved templates",
		},
		async () => {
			const { templates } = await templateUseCases.listTemplates();
			return {
				templates: templates.filter((t) => t.approvalStatus === "approved"),
			};
		},
	);
}
