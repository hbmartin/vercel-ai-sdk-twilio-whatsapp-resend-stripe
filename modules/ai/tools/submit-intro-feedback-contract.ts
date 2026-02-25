import { z } from "zod";
import type { UserId } from "@/modules/kernel/domain";

export const SUBMIT_INTRO_FEEDBACK_TOOL_DESCRIPTION =
	"Submit feedback about a recent introduction. Use when the user wants to rate or comment on an introduction they received.";

export const submitIntroFeedbackInputSchema = z.object({
	rating: z
		.number()
		.int()
		.min(1)
		.max(5)
		.describe("Rating from 1 to 5 for the introduction"),
	feedback: z
		.string()
		.optional()
		.describe("Optional free-text feedback about the introduction"),
});

export const submitIntroFeedbackResultSchema = z.discriminatedUnion("status", [
	z.object({ status: z.literal("recorded") }),
	z.object({ status: z.literal("not_found") }),
	z.object({ status: z.literal("error") }),
]);

export type SubmitIntroFeedbackResult = z.infer<
	typeof submitIntroFeedbackResultSchema
>;

export type SubmitIntroFeedbackUseCase = (params: {
	userId: UserId;
	rating: number;
	feedback?: string | undefined;
}) => Promise<{ outcome: "recorded" | "not_found" }>;
