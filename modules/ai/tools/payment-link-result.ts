import { z } from "zod";

export const sendPaymentLinkResultSchema = z.discriminatedUnion("status", [
	z.object({
		status: z.literal("success"),
		url: z.string().min(1),
	}),
	z.object({
		status: z.literal("failure"),
		error: z.string().optional(),
	}),
]);

export type SendPaymentLinkResult = z.infer<typeof sendPaymentLinkResultSchema>;
