"use server";

import { getTemplateUseCases } from "@/app/composition/whatsapp";
import { PERMISSION_KEYS } from "@/modules/admin";
import { withAdminAction } from "../auth-utils";
import type { ListTemplatesResult } from "./contracts";

const templateUseCases = getTemplateUseCases();

export async function listTemplates(): Promise<ListTemplatesResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.TEMPLATES_READ,
			fallbackError: "Failed to list templates",
		},
		async () => {
			const result = await templateUseCases.listTemplates();
			return {
				templates: result.templates,
			};
		},
	);
}
