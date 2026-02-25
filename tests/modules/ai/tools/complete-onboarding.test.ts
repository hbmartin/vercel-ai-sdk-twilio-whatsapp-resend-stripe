import { beforeEach, describe, expect, it, vi } from "vitest";
import { createCompleteOnboardingTool } from "@/modules/ai/tools/complete-onboarding";
import { asUserId } from "@/modules/kernel/domain";

const userId = asUserId("user-1");

const validInput = {
	profile: {
		industryExpertise: ["fintech", "AI"],
		connectionPreferences: "founders and investors",
		socialStyle: "intimate dinners",
		geographicPreferences: ["NYC", "SF"],
		dietaryRestrictions: "vegetarian",
		conversationTopics: ["AI philosophy", "markets"],
	},
	summary:
		"A fintech founder who enjoys intimate dinners and AI conversations.",
};

describe("createCompleteOnboardingTool", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("inputSchema", () => {
		it("accepts valid input", () => {
			const tool = createCompleteOnboardingTool({
				userId,
				completeOnboarding: vi.fn(),
			});

			const result = tool.inputSchema.safeParse(validInput);
			expect(result.success).toBe(true);
		});

		it("rejects empty industryExpertise array", () => {
			const tool = createCompleteOnboardingTool({
				userId,
				completeOnboarding: vi.fn(),
			});

			const result = tool.inputSchema.safeParse({
				...validInput,
				profile: { ...validInput.profile, industryExpertise: [] },
			});
			expect(result.success).toBe(false);
		});

		it("rejects empty summary", () => {
			const tool = createCompleteOnboardingTool({
				userId,
				completeOnboarding: vi.fn(),
			});

			const result = tool.inputSchema.safeParse({
				...validInput,
				summary: "",
			});
			expect(result.success).toBe(false);
		});

		it("accepts partial profile fields", () => {
			const tool = createCompleteOnboardingTool({
				userId,
				completeOnboarding: vi.fn(),
			});

			const result = tool.inputSchema.safeParse({
				...validInput,
				profile: { industryExpertise: ["fintech"] },
			});
			expect(result.success).toBe(true);
		});
	});

	describe("execute", () => {
		it("delegates to completeOnboarding use case with userId", async () => {
			const completeOnboarding = vi
				.fn()
				.mockResolvedValue({ outcome: "saved" });

			const tool = createCompleteOnboardingTool({
				userId,
				completeOnboarding,
			});

			const result = await tool.execute(validInput, { toolCallId: "test" });

			expect(completeOnboarding).toHaveBeenCalledWith({
				userId,
				profile: validInput.profile,
				summary: validInput.summary,
			});
			expect(result.outcome).toBe("saved");
		});

		it("passes through not_found outcome", async () => {
			const completeOnboarding = vi
				.fn()
				.mockResolvedValue({ outcome: "not_found" });

			const tool = createCompleteOnboardingTool({
				userId,
				completeOnboarding,
			});

			const result = await tool.execute(validInput, { toolCallId: "test" });

			expect(result.outcome).toBe("not_found");
		});

		it("passes through error outcome", async () => {
			const completeOnboarding = vi
				.fn()
				.mockResolvedValue({ outcome: "error", error: "DB connection failed" });

			const tool = createCompleteOnboardingTool({
				userId,
				completeOnboarding,
			});

			const result = await tool.execute(validInput, { toolCallId: "test" });

			expect(result).toEqual({
				outcome: "error",
				error: "DB connection failed",
			});
		});

		it("passes through saved with payment link success", async () => {
			const completeOnboarding = vi.fn().mockResolvedValue({
				outcome: "saved",
				paymentLink: { status: "success", url: "https://example.com/pay/abc" },
			});

			const tool = createCompleteOnboardingTool({
				userId,
				completeOnboarding,
			});

			const result = await tool.execute(validInput, { toolCallId: "test" });

			expect(result).toEqual({
				outcome: "saved",
				paymentLink: { status: "success", url: "https://example.com/pay/abc" },
			});
		});

		it("passes through saved with payment link failed", async () => {
			const completeOnboarding = vi.fn().mockResolvedValue({
				outcome: "saved",
				paymentLink: { status: "failed" },
			});

			const tool = createCompleteOnboardingTool({
				userId,
				completeOnboarding,
			});

			const result = await tool.execute(validInput, { toolCallId: "test" });

			expect(result).toEqual({
				outcome: "saved",
				paymentLink: { status: "failed" },
			});
		});
	});

	describe("toModelOutput", () => {
		const tool = createCompleteOnboardingTool({
			userId,
			completeOnboarding: vi.fn(),
		});

		it("formats saved output with no payment link", () => {
			const result = tool.toModelOutput?.({
				args: validInput,
				output: { outcome: "saved", paymentLink: { status: "none" } },
			});

			expect(result).toEqual({
				type: "text",
				value:
					"Onboarding profile saved successfully. The member is now fully onboarded.",
			});
		});

		it("formats saved output with payment link success", () => {
			const result = tool.toModelOutput?.({
				args: validInput,
				output: {
					outcome: "saved",
					paymentLink: {
						status: "success",
						url: "https://example.com/pay/abc",
					},
				},
			});

			expect(result).toEqual({
				type: "text",
				value:
					"Onboarding profile saved successfully. The member is now fully onboarded. Payment link: https://example.com/pay/abc",
			});
		});

		it("formats saved output with payment link failed", () => {
			const result = tool.toModelOutput?.({
				args: validInput,
				output: { outcome: "saved", paymentLink: { status: "failed" } },
			});

			expect(result).toEqual({
				type: "text",
				value:
					"Onboarding profile saved successfully. The member is now fully onboarded. Payment link could not be generated — the member can request it again.",
			});
		});

		it("formats not_found output", () => {
			const result = tool.toModelOutput?.({
				args: validInput,
				output: { outcome: "not_found" },
			});

			expect(result).toEqual({
				type: "text",
				value: "Could not save the onboarding profile: user not found.",
			});
		});

		it("formats error output", () => {
			const result = tool.toModelOutput?.({
				args: validInput,
				output: { outcome: "error", error: "timeout" },
			});

			expect(result).toEqual({
				type: "text",
				value:
					"I could not save onboarding right now. Please retry completion.",
			});
		});
	});
});
