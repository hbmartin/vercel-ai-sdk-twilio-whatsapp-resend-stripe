import { z } from "zod";
import type { UserId } from "@/modules/kernel/domain";

export const LOOKUP_INTRO_REQUESTS_TOOL_DESCRIPTION =
	"Look up the user's introduction requests and their current status. Use when the user asks about their pending introductions or wants to know what's happening with a request.";

export const lookupIntroRequestsInputSchema = z.object({});

export const lookupIntroRequestsResultSchema = z.discriminatedUnion("status", [
	z.object({
		status: z.literal("found"),
		requests: z.array(
			z.object({
				requestId: z.string().min(1),
				summary: z.string(),
				introsMade: z.number().int().min(0),
				createdAt: z.string(),
				workflowStatus: z.string().optional(),
			}),
		),
	}),
	z.object({
		status: z.literal("none"),
	}),
	z.object({
		status: z.literal("error"),
	}),
]);

export type LookupIntroRequestsResult = z.infer<
	typeof lookupIntroRequestsResultSchema
>;

export interface LookupIntroRequestsUseCaseResult {
	requests: Array<{
		requestId: string;
		summary: string;
		introsMade: number;
		createdAt: string;
		workflowStatus?: string | undefined;
	}>;
}

export type LookupIntroRequestsUseCase = (params: {
	userId: UserId;
}) => Promise<LookupIntroRequestsUseCaseResult>;
