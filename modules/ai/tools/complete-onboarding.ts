import { tool } from "ai";
import type { UserId } from "@/modules/kernel/domain";
import type { CompleteOnboarding } from "@/modules/users";
import {
	COMPLETE_ONBOARDING_TOOL_DESCRIPTION,
	completeOnboardingInputSchema,
} from "./complete-onboarding-contract";

export type CompleteOnboardingResult = CompleteOnboarding.Result;

export interface CreateCompleteOnboardingToolDependencies {
	userId: UserId;
	completeOnboarding: (
		params: CompleteOnboarding.Params,
	) => Promise<CompleteOnboarding.Result>;
}

export function createCompleteOnboardingTool(
	dependencies: CreateCompleteOnboardingToolDependencies,
) {
	return tool({
		description: COMPLETE_ONBOARDING_TOOL_DESCRIPTION,
		inputSchema: completeOnboardingInputSchema,
		execute: (input) =>
			dependencies.completeOnboarding({
				userId: dependencies.userId,
				profile: input.profile,
				summary: input.summary,
			}),
		toModelOutput: ({ output }) => {
			if (output.outcome === "saved") {
				const base =
					"Onboarding profile saved successfully. The member is now fully onboarded.";
				switch (output.paymentLink.status) {
					case "success":
						return {
							type: "text" as const,
							value: `${base} Payment link: ${output.paymentLink.url}`,
						};
					case "failed":
						return {
							type: "text" as const,
							value: `${base} Payment link could not be generated — the member can request it again.`,
						};
					case "none":
						return { type: "text" as const, value: base };
				}
			}

			if (output.outcome === "not_found") {
				return {
					type: "text" as const,
					value: "Could not save the onboarding profile: user not found.",
				};
			}

			return {
				type: "text" as const,
				value:
					"I could not save onboarding right now. Please retry completion.",
			};
		},
	});
}
