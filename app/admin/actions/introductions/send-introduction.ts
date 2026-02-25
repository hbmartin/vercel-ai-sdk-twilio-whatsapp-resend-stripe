"use server";

import { PERMISSION_KEYS } from "@/modules/admin";
import {
	asIntroductionRequestId,
	type IntroductionsAdminDataSource,
	type SendIntroductionParams,
} from "@/modules/introductions";
import { asUserId } from "@/modules/kernel/domain";
import { withAdminAction } from "../auth-utils";
import type { SendIntroductionResult } from "./introductions-types";
import { resolveIntroductionsUseCases } from "./resolve-use-cases";

type SendIntroductionActionInput = Omit<
	SendIntroductionParams,
	"createdByAdminId" | "requestId" | "selectedUserId"
> & {
	requestId: string;
	selectedUserId: string;
	mode?: IntroductionsAdminDataSource;
};

export async function sendIntroductionAction(
	params: SendIntroductionActionInput,
): Promise<SendIntroductionResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.INTRODUCTIONS_WRITE,
			fallbackError: "Failed to send introduction",
		},
		async (session) => {
			const resolution = resolveIntroductionsUseCases(params.mode);
			const result = await resolution.useCases.sendIntroduction({
				requestId: asIntroductionRequestId(params.requestId),
				selectedUserId: asUserId(params.selectedUserId),
				createdByAdminId: session.userId,
				aiIntro: params.aiIntro,
				editedIntro: params.editedIntro,
			});

			if (resolution.mode === "demo") {
				const preview = resolution.bundle.previewEmailGateway.getLastPreview();
				return {
					result,
					emailPreview: preview
						? {
								subject: preview.subject,
								recipients: [...preview.to],
								previewId: preview.previewId,
							}
						: undefined,
				};
			}

			return { result };
		},
	);
}
