import { z } from "zod";
import { onboardingProfileSchema } from "@/modules/users";

export const COMPLETE_ONBOARDING_TOOL_DESCRIPTION =
	"Save the completed onboarding profile. Call when your summary and all profile fields (industryExpertise, connectionPreferences, socialStyle, geographicPreferences, dietaryRestrictions, conversationTopics, goals90d, eventFit, notes) have been gathered from the conversation.";

export const completeOnboardingInputSchema = z.object({
	profile: onboardingProfileSchema,
	summary: z
		.string()
		.min(1)
		.describe(
			"A free-text summary of the member's preferences and personality for future system prompts",
		),
});
