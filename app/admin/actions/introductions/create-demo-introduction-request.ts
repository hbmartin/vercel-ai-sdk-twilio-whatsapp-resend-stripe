"use server";

import { PERMISSION_KEYS } from "@/modules/admin";
import { asUserId, ValidationError } from "@/modules/kernel/domain";
import { type ActionResult, withAdminAction } from "../auth-utils";
import { resolveIntroductionsUseCases } from "./resolve-use-cases";

export interface CreateDemoIntroductionRequestInput {
	requesterUserId: string;
	messageText: string;
	notes?: string;
}

export type CreateDemoIntroductionRequestResult = ActionResult<{
	requestId: string;
}>;

export async function createDemoIntroductionRequestAction(
	params: CreateDemoIntroductionRequestInput,
): Promise<CreateDemoIntroductionRequestResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.INTRODUCTIONS_WRITE,
			fallbackError: "Failed to create demo introduction request",
		},
		async () => {
			const { useCases } = resolveIntroductionsUseCases("demo");
			const result = await useCases.requestIntroduction({
				requesterUserId: asUserId(params.requesterUserId),
				originalMessages: [
					{
						text: params.messageText,
						channel: "chat" as const,
					},
				],
				structuredCriteria: {},
				notes: params.notes,
			});

			if (result.outcome === "limit_reached") {
				throw new ValidationError(
					`Open request limit reached (${result.limit}). Please resolve existing requests before creating another.`,
					{
						formErrors: [`Open request limit reached (${result.limit}).`],
					},
				);
			}

			return { requestId: result.requestId };
		},
	);
}
