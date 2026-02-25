import type { UserId } from "@/modules/kernel/domain";
import { createStatusMappedTool } from "./create-status-mapped-tool";
import {
	SUBMIT_INTRO_FEEDBACK_TOOL_DESCRIPTION,
	type SubmitIntroFeedbackResult,
	type SubmitIntroFeedbackUseCase,
	submitIntroFeedbackInputSchema,
} from "./submit-intro-feedback-contract";

export interface CreateSubmitIntroFeedbackToolDependencies {
	userId: UserId;
	submitIntroFeedback: SubmitIntroFeedbackUseCase;
}

const STATUS_MESSAGES: Record<SubmitIntroFeedbackResult["status"], string> = {
	recorded:
		"Feedback recorded successfully. Thank the user for sharing their experience.",
	not_found:
		"No introduction awaiting feedback for this user. They may not have a pending feedback request.",
	error: "Something went wrong recording feedback. Ask the user to try again.",
};

export function createSubmitIntroFeedbackTool(
	dependencies: CreateSubmitIntroFeedbackToolDependencies,
) {
	return createStatusMappedTool<
		typeof submitIntroFeedbackInputSchema,
		SubmitIntroFeedbackResult
	>({
		toolName: "submit-intro-feedback",
		description: SUBMIT_INTRO_FEEDBACK_TOOL_DESCRIPTION,
		inputSchema: submitIntroFeedbackInputSchema,
		messages: STATUS_MESSAGES,
		errorResult: () => ({ status: "error" as const }),
		async execute(input) {
			const result = await dependencies.submitIntroFeedback({
				userId: dependencies.userId,
				rating: input.rating,
				feedback: input.feedback,
			});
			return { status: result.outcome };
		},
	});
}
