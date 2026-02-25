import type { getIntroductionsUseCases } from "@/app/composition/introductions";
import type { ActionResult } from "../auth-utils";

export type GenerateIntroDraftResult = ActionResult<{
	draft: Awaited<
		ReturnType<
			ReturnType<typeof getIntroductionsUseCases>["generateMutualIntroDraft"]
		>
	>;
}>;

export type GetIntroductionRequestDetailResult = ActionResult<{
	detail: Awaited<
		ReturnType<
			ReturnType<
				typeof getIntroductionsUseCases
			>["getIntroductionRequestDetail"]
		>
	>;
}>;

export type ListIntroductionRequestsResult = ActionResult<{
	requests: Awaited<
		ReturnType<
			ReturnType<typeof getIntroductionsUseCases>["listIntroductionRequests"]
		>
	>;
}>;

export type SearchInternalCandidatesResult = ActionResult<{
	candidates: Awaited<
		ReturnType<
			ReturnType<
				typeof getIntroductionsUseCases
			>["searchInternalCandidatesByName"]
		>
	>;
}>;

export interface DemoEmailPreview {
	subject: string;
	recipients: string[];
	previewId: string;
}

export type SendIntroductionResult = ActionResult<{
	result: Awaited<
		ReturnType<ReturnType<typeof getIntroductionsUseCases>["sendIntroduction"]>
	>;
	emailPreview?: DemoEmailPreview | undefined;
}>;
