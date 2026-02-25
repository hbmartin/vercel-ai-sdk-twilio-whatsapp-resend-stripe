import { z } from "zod";
import type { UserId } from "@/modules/kernel/domain";

export const CONFIRM_CONNECTION_TOOL_DESCRIPTION =
	"Confirm or report that a connection from an introduction has or has not been made. Use when the user says they have or have not connected with the person they were introduced to.";

export const confirmConnectionInputSchema = z.object({
	confirmed: z
		.boolean()
		.describe("Whether the user confirms they connected with the other person"),
});

// Tool schema includes an explicit "error" status so transport-level failures can
// be modeled consistently. The use case itself only returns business outcomes.
export const confirmConnectionResultSchema = z.discriminatedUnion("status", [
	z.object({ status: z.literal("confirmed") }),
	z.object({ status: z.literal("not_yet_recorded") }),
	z.object({ status: z.literal("not_found") }),
	z.object({ status: z.literal("error") }),
]);

export type ConfirmConnectionToolResult = z.infer<
	typeof confirmConnectionResultSchema
>;

export type ConfirmConnectionToolUseCase = (params: {
	userId: UserId;
	confirmed: boolean;
}) => Promise<{ outcome: "confirmed" | "not_yet_recorded" | "not_found" }>;
