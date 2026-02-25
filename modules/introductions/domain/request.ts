import { z } from "zod";

export const MIN_INTRODUCTION_MESSAGE_LENGTH = 100;

export const introductionOriginalMessageSchema = z.object({
	messageId: z.string().min(1).optional(),
	text: z.string().min(1),
	createdAt: z.string().datetime().optional(),
	channel: z.literal("chat"),
	metadata: z.record(z.string(), z.unknown()).optional(),
});

export interface IntroductionOriginalMessage {
	messageId?: string | undefined;
	text: string;
	createdAt?: string | undefined;
	channel: "chat";
	metadata?: Record<string, unknown> | undefined;
}

export const introductionOriginalMessagesSchema = z
	.array(introductionOriginalMessageSchema)
	.min(1);

export const introductionStructuredCriteriaSchema = z.record(
	z.string(),
	z.unknown(),
);

export interface IntroductionStructuredCriteria {
	[key: string]: unknown;
}
