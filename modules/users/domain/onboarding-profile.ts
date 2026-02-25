import { z } from "zod";

export const onboardingProfileSchema = z.object({
	industryExpertise: z.array(z.string()).min(1).optional(),
	connectionPreferences: z.string().min(1).optional(),
	socialStyle: z.string().min(1).optional(),
	geographicPreferences: z.array(z.string()).min(1).optional(),
	dietaryRestrictions: z.string().optional(),
	conversationTopics: z.array(z.string()).min(1).optional(),
	goals90d: z.string().min(1).optional(),
	eventFit: z.string().min(1).optional(),
	confidenceScores: z.record(z.string(), z.number().min(0).max(1)).optional(),
	notes: z.array(z.string()).optional(),
});

export type OnboardingProfile = z.infer<typeof onboardingProfileSchema>;

export const onboardingMetadataSchema = z.object({
	completedAt: z.string().datetime(),
	version: z.literal(1),
});

export type OnboardingMetadata = z.infer<typeof onboardingMetadataSchema>;

export const onboardingRecordSchema = z.object({
	profile: onboardingProfileSchema,
	metadata: onboardingMetadataSchema,
});

export type OnboardingRecord = z.infer<typeof onboardingRecordSchema>;
