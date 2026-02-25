"use server";

import { PERMISSION_KEYS } from "@/modules/admin";
import {
	asIntroductionRequestId,
	type IntroductionsAdminDataSource,
} from "@/modules/introductions";
import { withAdminAction } from "../auth-utils";
import type { GetIntroductionRequestDetailResult } from "./introductions-types";
import { resolveIntroductionsUseCases } from "./resolve-use-cases";

export async function getIntroductionRequestDetailAction(params: {
	requestId: string;
	mode?: IntroductionsAdminDataSource;
}): Promise<GetIntroductionRequestDetailResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.INTRODUCTIONS_READ,
			fallbackError: "Failed to load introduction request detail",
		},
		async () => {
			const { useCases } = resolveIntroductionsUseCases(params.mode);
			const detail = await useCases.getIntroductionRequestDetail({
				requestId: asIntroductionRequestId(params.requestId),
			});
			return { detail };
		},
	);
}
