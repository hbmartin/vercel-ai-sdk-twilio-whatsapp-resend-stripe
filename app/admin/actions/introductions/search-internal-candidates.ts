"use server";

import { PERMISSION_KEYS } from "@/modules/admin";
import type { IntroductionsAdminDataSource } from "@/modules/introductions";
import { asUserId } from "@/modules/kernel/domain";
import { withAdminAction } from "../auth-utils";
import type { SearchInternalCandidatesResult } from "./introductions-types";
import { resolveIntroductionsUseCases } from "./resolve-use-cases";

export async function searchInternalCandidatesAction(params: {
	requesterUserId: string;
	query: string;
	limit?: number;
	mode?: IntroductionsAdminDataSource;
}): Promise<SearchInternalCandidatesResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.INTRODUCTIONS_WRITE,
			fallbackError: "Failed to search internal candidates",
		},
		async () => {
			const { useCases } = resolveIntroductionsUseCases(params.mode);
			const candidates = await useCases.searchInternalCandidatesByName({
				requesterUserId: asUserId(params.requesterUserId),
				query: params.query,
				...(params.limit !== undefined ? { limit: params.limit } : {}),
			});
			return { candidates };
		},
	);
}
