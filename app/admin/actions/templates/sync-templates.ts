"use server";

import { getTemplateUseCases } from "@/app/composition/whatsapp";
import { PERMISSION_KEYS } from "@/modules/admin";
import { withAdminAction } from "../auth-utils";
import type { SyncTemplatesResult } from "./contracts";

const templateUseCases = getTemplateUseCases();

export async function syncTemplates(): Promise<SyncTemplatesResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.TEMPLATES_READ,
			fallbackError: "Failed to sync templates",
		},
		async () => {
			const result = await templateUseCases.syncTemplates();
			return {
				templates: result.templates,
				syncedAt: result.syncedAt,
			};
		},
	);
}
