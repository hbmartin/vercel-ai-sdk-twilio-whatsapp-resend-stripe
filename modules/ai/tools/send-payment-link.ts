import { tool } from "ai";
import { z } from "zod";
import type { UserId } from "@/modules/kernel/domain";
import type { SendPaymentLinkResult } from "./payment-link-result";
import type { GetPaymentLinkParams } from "./send-payment-link-contract";

export function createSendPaymentLinkTool(deps: {
	userId: UserId;
	getPaymentLink: (
		params: GetPaymentLinkParams,
	) => Promise<SendPaymentLinkResult>;
}) {
	return tool({
		description:
			"Send payment link to complete membership. Use when user expresses readiness to join.",
		inputSchema: z.object({}),
		execute: () => {
			return deps.getPaymentLink({
				userId: deps.userId,
			});
		},
		toModelOutput: ({ output }) => {
			if (output.status === "success") {
				return {
					type: "text" as const,
					value: `Payment link generated: ${output.url}`,
				};
			}
			const suffix = output.error ? ` Reason: ${output.error}` : "";
			return {
				type: "text" as const,
				value: `Unable to generate payment link right now.${suffix}`,
			};
		},
	});
}
