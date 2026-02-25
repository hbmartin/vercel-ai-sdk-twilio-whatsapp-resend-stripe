"use server";

import { getTemplateUseCases } from "@/app/composition/whatsapp";
import { PERMISSION_KEYS } from "@/modules/admin";
import type { CreateTemplateInput } from "@/modules/whatsapp";
import { withAdminAction } from "../auth-utils";
import type { CreateTemplateOptions, CreateTemplateResult } from "./contracts";

const templateUseCases = getTemplateUseCases();

export async function createTemplate(
	input: CreateTemplateInput,
	options: CreateTemplateOptions = {},
): Promise<CreateTemplateResult> {
	const { acknowledgeWarnings = false, autoSubmitApproval = false } = options;

	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.TEMPLATES_WRITE,
			fallbackError: "Failed to create template",
		},
		async () => {
			const result = await templateUseCases.createTemplate({
				input,
				acknowledgeWarnings,
				autoSubmitApproval,
			});
			return {
				template: result.template,
				warnings: result.warnings,
				submittedForApproval: result.submittedForApproval,
				autoSubmitError: result.autoSubmitError,
			};
		},
	);
}
