"use server";

import { PERMISSION_KEYS } from "@/modules/admin";
import type { IntroductionsAdminDataSource } from "@/modules/introductions";
import { withAdminAction } from "../auth-utils";
import type { ListIntroductionRequestsResult } from "./introductions-types";
import { resolveIntroductionsUseCases } from "./resolve-use-cases";

export async function listIntroductionRequestsAction(params?: {
	openOnly?: boolean;
	mode?: IntroductionsAdminDataSource;
}): Promise<ListIntroductionRequestsResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.INTRODUCTIONS_READ,
			fallbackError: "Failed to load introduction requests",
		},
		async () => {
			const { useCases } = resolveIntroductionsUseCases(params?.mode);
			const requests = await useCases.listIntroductionRequests({
				openOnly: params?.openOnly ?? true,
			});
			return {
				requests,
			};
		},
	);
}
