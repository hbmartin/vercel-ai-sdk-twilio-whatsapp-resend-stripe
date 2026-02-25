import { z } from "zod";
import type { UserId } from "@/modules/kernel/domain";

export const CHECK_CONSENT_STATUS_TOOL_DESCRIPTION =
	"Check the current status of a consent workflow for one of the user's introduction requests. Use when the user asks about progress on a specific introduction.";

export const checkConsentStatusInputSchema = z.object({
	request_id: z
		.string()
		.min(1)
		.describe("The introduction request ID to check status for"),
});

export const checkConsentStatusResultSchema = z.discriminatedUnion("status", [
	z.object({
		status: z.literal("found"),
		workflowStatus: z.string(),
		candidatePosition: z.number().int().positive().optional(),
		totalCandidates: z.number().int().min(0).optional(),
	}),
	z.object({
		status: z.literal("no_workflow"),
	}),
	z.object({
		status: z.literal("not_found"),
	}),
	z.object({
		status: z.literal("error"),
	}),
]);

export type CheckConsentStatusResult = z.infer<
	typeof checkConsentStatusResultSchema
>;

export interface CheckConsentStatusUseCaseResult {
	outcome: "found" | "no_workflow" | "not_found";
	workflowStatus?: string | undefined;
	candidatePosition?: number | undefined;
	totalCandidates?: number | undefined;
}

export type CheckConsentStatusUseCase = (params: {
	userId: UserId;
	requestId: string;
}) => Promise<CheckConsentStatusUseCaseResult>;
