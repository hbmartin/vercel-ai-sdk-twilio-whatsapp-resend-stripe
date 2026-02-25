"use server";

import { getConsentWorkflowUseCases } from "@/app/composition/consent-workflows";
import { PERMISSION_KEYS } from "@/modules/admin";
import { asIntroductionRequestId } from "@/modules/introductions";
import { asUserId } from "@/modules/kernel/domain";
import { withAdminAction } from "../auth-utils";
import type { ApproveAndQueueCandidatesResult } from "./consent-workflow-types";

interface CandidateInput {
	userId: string;
	rank: 1 | 2 | 3;
	editedIntro?: string;
	aiIntro?: string;
}

interface ApproveAndQueueCandidatesInput {
	requestId: string;
	candidates: CandidateInput[];
}

export async function approveAndQueueCandidatesAction(
	params: ApproveAndQueueCandidatesInput,
): Promise<ApproveAndQueueCandidatesResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.INTRODUCTIONS_WRITE,
			fallbackError: "Failed to approve and queue candidates",
		},
		async (session) => {
			const useCases = getConsentWorkflowUseCases();
			const result = await useCases.approveAndQueueCandidates({
				requestId: asIntroductionRequestId(params.requestId),
				candidates: params.candidates.map((c) => ({
					userId: asUserId(c.userId),
					rank: c.rank,
					editedIntro: c.editedIntro,
					aiIntro: c.aiIntro,
				})),
				adminUserId: session.userId,
			});
			return { result };
		},
	);
}
