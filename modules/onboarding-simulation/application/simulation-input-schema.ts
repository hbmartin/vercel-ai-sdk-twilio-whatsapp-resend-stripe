import { z } from "zod";

export const simulationTargetSchema = z.object({
	name: z.string().min(1).max(256),
	email: z.string().email().max(256),
	externalRef: z.string().min(1),
	externalSource: z.string().min(1),
});

const MAX_TRANSCRIPT_MESSAGES = 50;

const simulationMessageSchema = z.object({
	role: z.enum(["user", "assistant"]),
	content: z.string().min(1),
});

export const simulationTurnInputSchema = z.object({
	target: simulationTargetSchema,
	transcript: z.array(simulationMessageSchema).max(MAX_TRANSCRIPT_MESSAGES),
	enrichedFields: z.record(z.string(), z.string()).optional(),
});
