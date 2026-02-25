import { z } from "zod";
import type { UserId } from "@/modules/kernel/domain";

export const RESPOND_TO_CONSENT_REQUEST_TOOL_DESCRIPTION =
	"Respond to a pending consent request for an introduction. Use when a user explicitly accepts or declines a pending introduction.";

export const respondToConsentRequestInputSchema = z.object({
	response: z
		.enum(["accept", "decline"])
		.describe("Whether the user accepts or declines the introduction"),
});

export const respondToConsentRequestResultSchema = z.discriminatedUnion(
	"status",
	[
		z.object({ status: z.literal("accepted") }),
		z.object({ status: z.literal("declined") }),
		z.object({ status: z.literal("already_resolved") }),
		z.object({ status: z.literal("not_found") }),
		z.object({ status: z.literal("error") }),
	],
);

export type RespondToConsentRequestResult = z.infer<
	typeof respondToConsentRequestResultSchema
>;

export type RespondToConsentRequestUseCase = (params: {
	userId: UserId;
	response: "accept" | "decline";
}) => Promise<{
	outcome: "accepted" | "declined" | "already_resolved" | "not_found";
}>;
