import { describe, expect, it } from "vitest";
import type { OnboardingBranding } from "@/modules/ai/application/prompts/onboarding-prompt";
import { buildOnboardingSystemPrompt } from "@/modules/ai/application/prompts/onboarding-prompt";

const testBranding: OnboardingBranding = {
	brandName: "TestBrand",
	avatarName: "TestAvatar",
};

describe("buildOnboardingSystemPrompt", () => {
	it("includes the member name in known context", () => {
		const result = buildOnboardingSystemPrompt(
			{ userName: "Alex" },
			testBranding,
		);

		expect(result).toContain("- Name: Alex");
	});

	it("includes all enriched fields when provided", () => {
		const result = buildOnboardingSystemPrompt(
			{
				userName: "Alex",
				userEmail: "alex@example.com",
				enrichedFields: {
					"Job Title": "Partner",
					Company: "Acme Capital",
					Industry: "Venture Capital",
					"Primary Location": "San Francisco, CA",
				},
			},
			testBranding,
		);

		expect(result).toContain("- Name: Alex");
		expect(result).toContain("- Email: alex@example.com");
		expect(result).toContain("- Job Title: Partner");
		expect(result).toContain("- Company: Acme Capital");
		expect(result).toContain("- Industry: Venture Capital");
		expect(result).toContain("- Primary Location: San Francisco, CA");
	});

	it("omits enriched fields when not provided", () => {
		const result = buildOnboardingSystemPrompt(
			{ userName: "Alex" },
			testBranding,
		);

		expect(result).not.toContain("- Email:");
		expect(result).not.toContain("- Job Title:");
		expect(result).not.toContain("- Company:");
		expect(result).not.toContain("- Industry:");
		expect(result).not.toContain("- Primary Location:");
	});

	it("handles empty enrichedFields object", () => {
		const result = buildOnboardingSystemPrompt(
			{ userName: "Alex", enrichedFields: {} },
			testBranding,
		);

		expect(result).toContain("- Name: Alex");
		const knownSection = result.split("## Known Context")[1]?.split("##")[0];
		const lines =
			knownSection
				?.trim()
				.split("\n")
				.filter((l) => l.startsWith("- ")) ?? [];
		expect(lines).toHaveLength(1);
	});

	it("references the completeOnboarding tool", () => {
		const result = buildOnboardingSystemPrompt(
			{ userName: "Alex" },
			testBranding,
		);

		expect(result).toContain("completeOnboarding");
	});

	it("lists all profile fields to collect", () => {
		const result = buildOnboardingSystemPrompt(
			{ userName: "Alex" },
			testBranding,
		);

		expect(result).toContain("industryExpertise");
		expect(result).toContain("connectionPreferences");
		expect(result).toContain("socialStyle");
		expect(result).toContain("geographicPreferences");
		expect(result).toContain("dietaryRestrictions");
		expect(result).toContain("conversationTopics");
		expect(result).toContain("notes");
	});

	it("includes interview flow guidelines", () => {
		const result = buildOnboardingSystemPrompt(
			{ userName: "Alex" },
			testBranding,
		);

		expect(result).toContain("Interview Flow");
		expect(result).toContain("one question at a time");
	});

	it("includes voice and tone guidance", () => {
		const result = buildOnboardingSystemPrompt(
			{ userName: "Alex" },
			testBranding,
		);

		expect(result).toContain("Voice & Tone");
		expect(result).toContain("Sovereign Voice");
	});

	it("uses the provided brand name in the prompt", () => {
		const result = buildOnboardingSystemPrompt(
			{ userName: "Alex" },
			testBranding,
		);

		expect(result).toContain("TestBrand Onboarding Interview");
		expect(result).toContain("AI concierge for TestBrand");
	});

	it("uses the provided avatar name in the prompt", () => {
		const result = buildOnboardingSystemPrompt(
			{ userName: "Alex" },
			testBranding,
		);

		expect(result).toContain("You are **TestAvatar**");
	});
});
