import { describe, expect, it, vi } from "vitest";
import {
	buildSystemPrompt,
	getRequestPromptFromHints,
	type RequestHints,
	systemPrompt,
} from "@/modules/ai";
import type { OnboardingRecord } from "@/modules/users";

const completedOnboardingProfile: OnboardingRecord = {
	profile: {
		industryExpertise: ["fintech"],
		connectionPreferences: "founders and investors",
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

const testOnboardingSummary =
	"A fintech-focused investor who prefers intimate dinners.";

describe("lib/ai/prompts", () => {
	const singleMessageHistory = [{ role: "user", content: "Hello" }];
	const multipleMessageHistory = [
		{ role: "user", content: "Hello" },
		{ role: "assistant", content: "Hi there" },
	];

	describe("getRequestPromptFromHints", () => {
		it("formats request hints into prompt string", () => {
			const hints: RequestHints = {
				latitude: "40.7128",
				longitude: "-74.0060",
				city: "New York",
				country: "US",
			};

			const result = getRequestPromptFromHints(hints);

			expect(result).toContain("lat: 40.7128");
			expect(result).toContain("lon: -74.0060");
			expect(result).toContain("city: New York");
			expect(result).toContain("country: US");
		});

		it("handles undefined values", () => {
			const hints: RequestHints = {
				latitude: undefined,
				longitude: undefined,
				city: undefined,
				country: undefined,
			};

			const result = getRequestPromptFromHints(hints);

			expect(result).toContain("lat: undefined");
			expect(result).toContain("lon: undefined");
			expect(result).toContain("city: undefined");
			expect(result).toContain("country: undefined");
		});
	});

	describe("buildSystemPrompt", () => {
		it("appends the user name to the prompt for active users", async () => {
			const edgeConfig = {
				getString: vi.fn().mockResolvedValue("Custom prompt"),
				get: vi.fn(),
				isEnabled: vi.fn(),
			};

			const result = await buildSystemPrompt({
				user: {
					name: "Taylor",
					status: "active",
					onboardingProfile: completedOnboardingProfile,
				},
				history: multipleMessageHistory,
				edgeConfig,
			});

			expect(result).toContain("Custom prompt");
			expect(result).toContain("User's Name: Taylor");
		});

		it("uses pre-payment prompt for pre-payment users with completed onboarding", async () => {
			const edgeConfig = {
				getString: vi.fn().mockResolvedValue("Custom prompt"),
				get: vi.fn(),
				isEnabled: vi.fn(),
			};

			const result = await buildSystemPrompt({
				user: {
					name: "Taylor",
					status: "pre_payment",
					onboardingProfile: completedOnboardingProfile,
				},
				history: multipleMessageHistory,
				edgeConfig,
			});

			expect(result).toContain("Available tool: sendPaymentLink");
			expect(result).toContain("User's Name: Taylor");
		});

		it("uses pre-payment prompt for payment_link_sending users with completed onboarding", async () => {
			const edgeConfig = {
				getString: vi.fn().mockResolvedValue("Custom prompt"),
				get: vi.fn(),
				isEnabled: vi.fn(),
			};

			const result = await buildSystemPrompt({
				user: {
					name: "Taylor",
					status: "payment_link_sending",
					onboardingProfile: completedOnboardingProfile,
				},
				history: multipleMessageHistory,
				edgeConfig,
			});

			expect(result).toContain("Available tool: sendPaymentLink");
			expect(result).toContain("User's Name: Taylor");
		});

		it("appends the onboarding introduction for a first-message conversation", async () => {
			const edgeConfig = {
				getString: vi.fn().mockResolvedValue("Custom prompt"),
				get: vi.fn(),
				isEnabled: vi.fn(),
			};

			const result = await buildSystemPrompt({
				user: {
					name: "Taylor",
					status: "active",
					onboardingProfile: completedOnboardingProfile,
				},
				history: singleMessageHistory,
				edgeConfig,
			});

			expect(result).toContain(
				"Introduce yourself to this new person with a message like:",
			);
			expect(result).toContain(
				"Hi {{first_name}} — I'm Agent, your concierge for the Sovereign Lifestyle.",
			);
			expect(result).toContain(
				"You've been approved for the App founding cohort!",
			);
			expect(result).toContain(
				"1. How much time do you want to give App each week?",
			);
			expect(result).toContain(
				"2. What are your ideal outcomes — deeper relationships, unique experiences, strategic investments?",
			);
		});

		it("uses AVATAR_NAME in the onboarding introduction when configured", async () => {
			vi.resetModules();
			process.env["AVATAR_NAME"] = "Fred";

			const { buildSystemPrompt: buildSystemPromptWithAvatarName } =
				await import("@/modules/ai/application/prompts/index");

			const edgeConfig = {
				getString: vi.fn().mockResolvedValue("Custom prompt"),
				get: vi.fn(),
				isEnabled: vi.fn(),
			};

			const result = await buildSystemPromptWithAvatarName({
				user: {
					name: "Taylor",
					status: "active",
					onboardingProfile: completedOnboardingProfile,
				},
				history: singleMessageHistory,
				edgeConfig,
			});

			expect(result).toContain(
				"Hi {{first_name}} — I'm Fred, your concierge for the Sovereign Lifestyle.",
			);

			delete process.env["AVATAR_NAME"];
			vi.resetModules();
		});

		it("uses onboarding prompt when onboardingProfile is null", async () => {
			const edgeConfig = {
				getString: vi.fn().mockResolvedValue("Custom prompt"),
				get: vi.fn(),
				isEnabled: vi.fn(),
			};

			const result = await buildSystemPrompt({
				user: {
					name: "Taylor",
					status: "active",
					onboardingProfile: null,
					email: "taylor@example.com",
				},
				history: multipleMessageHistory,
				edgeConfig,
			});

			expect(result).toContain("Onboarding Interview");
			expect(result).toContain("completeOnboarding");
			expect(result).not.toContain("Custom prompt");
		});

		it("uses onboarding prompt when onboardingProfile is undefined", async () => {
			const edgeConfig = {
				getString: vi.fn().mockResolvedValue("Custom prompt"),
				get: vi.fn(),
				isEnabled: vi.fn(),
			};

			const result = await buildSystemPrompt({
				user: { name: "Taylor", status: "active", email: "taylor@example.com" },
				history: multipleMessageHistory,
				edgeConfig,
			});

			expect(result).toContain("Onboarding Interview");
		});

		it("onboarding prompt takes priority over pre-payment for users without onboarding profile", async () => {
			const edgeConfig = {
				getString: vi.fn().mockResolvedValue("Custom prompt"),
				get: vi.fn(),
				isEnabled: vi.fn(),
			};

			const result = await buildSystemPrompt({
				user: {
					name: "Taylor",
					status: "pre_payment",
					onboardingProfile: null,
					email: "taylor@example.com",
				},
				history: multipleMessageHistory,
				edgeConfig,
			});

			expect(result).toContain("Onboarding Interview");
			expect(result).not.toContain("Available tool: sendPaymentLink");
		});

		it("includes enriched context in onboarding prompt", async () => {
			const result = await buildSystemPrompt({
				user: {
					name: "Taylor",
					status: "active",
					onboardingProfile: null,
					email: "taylor@example.com",
				},
				history: multipleMessageHistory,
				resolveEnrichedFields: async () => ({
					"Job Title": "Partner",
					Company: "Acme Capital",
				}),
			});

			expect(result).toContain("- Email: taylor@example.com");
			expect(result).toContain("- Job Title: Partner");
			expect(result).toContain("- Company: Acme Capital");
		});

		it("does not call resolveEnrichedFields when user has onboarding profile", async () => {
			const resolveEnrichedFields = vi.fn();
			const edgeConfig = {
				getString: vi.fn().mockResolvedValue("Custom prompt"),
				get: vi.fn(),
				isEnabled: vi.fn(),
			};

			await buildSystemPrompt({
				user: {
					name: "Taylor",
					status: "active",
					onboardingProfile: completedOnboardingProfile,
					email: "taylor@example.com",
				},
				history: multipleMessageHistory,
				edgeConfig,
				resolveEnrichedFields,
			});

			expect(resolveEnrichedFields).not.toHaveBeenCalled();
		});

		it("appends profile summary for onboarded active users", async () => {
			const edgeConfig = {
				getString: vi.fn().mockResolvedValue("Custom prompt"),
				get: vi.fn(),
				isEnabled: vi.fn(),
			};

			const result = await buildSystemPrompt({
				user: {
					name: "Taylor",
					status: "active",
					onboardingProfile: completedOnboardingProfile,
					onboardingSummary: testOnboardingSummary,
				},
				history: multipleMessageHistory,
				edgeConfig,
			});

			expect(result).toContain("Member Profile Summary:");
			expect(result).toContain(testOnboardingSummary);
		});

		it("does not append the onboarding introduction when history has multiple messages", async () => {
			const edgeConfig = {
				getString: vi.fn().mockResolvedValue("Custom prompt"),
				get: vi.fn(),
				isEnabled: vi.fn(),
			};

			const result = await buildSystemPrompt({
				user: {
					name: "Taylor",
					status: "active",
					onboardingProfile: completedOnboardingProfile,
				},
				history: multipleMessageHistory,
				edgeConfig,
			});

			expect(result).not.toContain(
				"Introduce yourself to this new person with a message like:",
			);
		});
	});

	describe("systemPrompt", () => {
		const defaultHints: RequestHints = {
			latitude: "40.7128",
			longitude: "-74.0060",
			city: "New York",
			country: "US",
		};

		it("includes system prompt for chat-model", () => {
			const result = systemPrompt({
				selectedChatModel: "chat-model",
				requestHints: defaultHints,
			});

			expect(result).toContain("city: New York");
		});

		it("includes system prompt for chat-model-haiku", () => {
			const result = systemPrompt({
				selectedChatModel: "chat-model-haiku",
				requestHints: defaultHints,
			});

			expect(result).toContain("city: New York");
		});

		it("includes location information in prompt", () => {
			const result = systemPrompt({
				selectedChatModel: "chat-model",
				requestHints: defaultHints,
			});

			expect(result).toContain("About the origin of user's request");
			expect(result).toContain("lat: 40.7128");
		});
	});
});
