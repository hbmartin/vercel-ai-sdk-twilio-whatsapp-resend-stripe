"use server";

import { getConsentWorkflowUseCases } from "@/app/composition/consent-workflows";
import { PERMISSION_KEYS } from "@/modules/admin";
import { asIntroductionRequestId } from "@/modules/introductions";
import { withAdminAction } from "../auth-utils";
import type { ListWorkflowsForRequestResult } from "./consent-workflow-types";

export async function listWorkflowsForRequestAction(params: {
	requestId: string;
}): Promise<ListWorkflowsForRequestResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.INTRODUCTIONS_READ,
			fallbackError: "Failed to load consent workflows",
		},
		async () => {
			const useCases = getConsentWorkflowUseCases();
			const workflows = await useCases.listWorkflowsForRequest({
				requestId: asIntroductionRequestId(params.requestId),
			});
			return { workflows };
		},
	);
}
