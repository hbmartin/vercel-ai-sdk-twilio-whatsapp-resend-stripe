"use server";

import { PERMISSION_KEYS } from "@/modules/admin";
import {
	asIntroductionRequestId,
	type IntroductionsAdminDataSource,
} from "@/modules/introductions";
import { asUserId } from "@/modules/kernel/domain";
import { withAdminAction } from "../auth-utils";
import type { GenerateIntroDraftResult } from "./introductions-types";
import { resolveIntroductionsUseCases } from "./resolve-use-cases";

export async function generateIntroDraftAction(params: {
	requestId: string;
	candidateUserId: string;
	mode?: IntroductionsAdminDataSource;
}): Promise<GenerateIntroDraftResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.INTRODUCTIONS_WRITE,
			fallbackError: "Failed to generate introduction draft",
		},
		async () => {
			const { useCases } = resolveIntroductionsUseCases(params.mode);
			const draft = await useCases.generateMutualIntroDraft({
				requestId: asIntroductionRequestId(params.requestId),
				candidateUserId: asUserId(params.candidateUserId),
			});
			return { draft };
		},
	);
}
