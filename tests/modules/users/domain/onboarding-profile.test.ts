import { describe, expect, it } from "vitest";
import {
	onboardingProfileSchema,
	onboardingRecordSchema,
} from "@/modules/users/domain/onboarding-profile";

describe("onboardingProfileSchema", () => {
	const validProfile = {
		industryExpertise: ["fintech", "AI"],
		connectionPreferences: "founders and investors",
		socialStyle: "intimate dinners",
		geographicPreferences: ["NYC", "SF"],
		dietaryRestrictions: "none",
		conversationTopics: ["AI philosophy", "markets"],
	};

	it("accepts a valid profile", () => {
		const result = onboardingProfileSchema.safeParse(validProfile);
		expect(result.success).toBe(true);
	});

	it("rejects empty industryExpertise", () => {
		const result = onboardingProfileSchema.safeParse({
			...validProfile,
			industryExpertise: [],
		});
		expect(result.success).toBe(false);
	});

	it("rejects empty connectionPreferences", () => {
		const result = onboardingProfileSchema.safeParse({
			...validProfile,
			connectionPreferences: "",
		});
		expect(result.success).toBe(false);
	});

	it("rejects empty socialStyle", () => {
		const result = onboardingProfileSchema.safeParse({
			...validProfile,
			socialStyle: "",
		});
		expect(result.success).toBe(false);
	});

	it("rejects empty geographicPreferences", () => {
		const result = onboardingProfileSchema.safeParse({
			...validProfile,
			geographicPreferences: [],
		});
		expect(result.success).toBe(false);
	});

	it("accepts empty dietaryRestrictions string", () => {
		const result = onboardingProfileSchema.safeParse({
			...validProfile,
			dietaryRestrictions: "",
		});
		expect(result.success).toBe(true);
	});

	it("rejects empty conversationTopics", () => {
		const result = onboardingProfileSchema.safeParse({
			...validProfile,
			conversationTopics: [],
		});
		expect(result.success).toBe(false);
	});

	it("accepts notes array", () => {
		const result = onboardingProfileSchema.safeParse({
			...validProfile,
			notes: ["Passionate about mentoring first-gen founders"],
		});
		expect(result.success).toBe(true);
	});

	it("accepts empty notes array", () => {
		const result = onboardingProfileSchema.safeParse({
			...validProfile,
			notes: [],
		});
		expect(result.success).toBe(true);
	});

	it("accepts partial profiles with missing fields", () => {
		const result = onboardingProfileSchema.safeParse({
			industryExpertise: ["fintech"],
		});
		expect(result.success).toBe(true);
	});

	it("accepts empty object", () => {
		const result = onboardingProfileSchema.safeParse({});
		expect(result.success).toBe(true);
	});
});

describe("onboardingRecordSchema", () => {
	const validRecord = {
		profile: {
			industryExpertise: ["fintech"],
			connectionPreferences: "founders",
			socialStyle: "intimate dinners",
			geographicPreferences: ["NYC"],
			dietaryRestrictions: "none",
			conversationTopics: ["AI"],
		},
		metadata: {
			completedAt: "2025-01-01T00:00:00Z",
			version: 1,
		},
	};

	it("accepts a valid record", () => {
		const result = onboardingRecordSchema.safeParse(validRecord);
		expect(result.success).toBe(true);
	});

	it("rejects wrong version", () => {
		const result = onboardingRecordSchema.safeParse({
			...validRecord,
			metadata: { ...validRecord.metadata, version: 2 },
		});
		expect(result.success).toBe(false);
	});

	it("rejects invalid completedAt datetime", () => {
		const result = onboardingRecordSchema.safeParse({
			...validRecord,
			metadata: { ...validRecord.metadata, completedAt: "not-a-date" },
		});
		expect(result.success).toBe(false);
	});
});
