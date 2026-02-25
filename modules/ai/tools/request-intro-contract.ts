import { z } from "zod";
import type { UserId } from "@/modules/kernel/domain";

export const REQUEST_INTRO_TOOL_DESCRIPTION =
	"Submit an introduction request when a fully onboarded active user explicitly asks to meet someone specific or by criteria.";

export const requestIntroOriginalMessageInputSchema = z.object({
	message_id: z.string().min(1).optional(),
	text: z.string().min(1),
	created_at: z.string().datetime().optional(),
	channel: z.literal("chat").default("chat"),
	metadata: z.record(z.string(), z.unknown()).optional(),
});

export const requestIntroInputSchema = z.object({
	original_messages: z.array(requestIntroOriginalMessageInputSchema).min(1),
	structured_data: z.record(z.string(), z.unknown()),
});

export const requestIntroResultSchema = z.discriminatedUnion("status", [
	z.object({
		status: z.literal("submitted"),
		requestId: z.string().min(1),
	}),
	z.object({
		status: z.literal("limit_reached"),
		limit: z.number().int().positive(),
	}),
	z.object({
		status: z.literal("error"),
	}),
]);

export type RequestIntroInput = z.infer<typeof requestIntroInputSchema>;
export type RequestIntroResult = z.infer<typeof requestIntroResultSchema>;

export interface RequestIntroOriginalMessage {
	messageId?: string | undefined;
	text: string;
	createdAt?: string | undefined;
	channel: "chat";
	metadata?: Record<string, unknown> | undefined;
}

export interface RequestIntroUseCaseParams {
	requesterUserId: UserId;
	originalMessages: RequestIntroOriginalMessage[];
	structuredCriteria: Record<string, unknown>;
}

export type RequestIntroUseCaseResult =
	| { outcome: "submitted"; requestId: string }
	| { outcome: "limit_reached"; limit: number };

export type RequestIntroUseCase = (
	params: RequestIntroUseCaseParams,
) => Promise<RequestIntroUseCaseResult>;
