import { describe, expect, it, vi } from "vitest";
import type { OnboardingBranding } from "@/modules/ai";
import { asUserId } from "@/modules/kernel/domain";
import { createRunSimulationTurn } from "@/modules/onboarding-simulation/application/use-cases/run-simulation-turn";
import {
	createScriptedLanguageModel,
	createTextResult,
	createToolCallResult,
} from "@/tests/support/mock-llm-harness";

const TEST_BRANDING: OnboardingBranding = {
	brandName: "TestBrand",
	avatarName: "TestAvatar",
};

describe("createRunSimulationTurn mega integration", () => {
	it("runs completeOnboarding tool loop using a scripted language model", async () => {
		const harness = createScriptedLanguageModel({
			steps: [
				{
					label: "request completeOnboarding",
					assert: (options) => {
						expect(
							options.prompt.some((message) => message.role === "system"),
						).toBe(true);
					},
					result: createToolCallResult({
						toolCallId: "tool-call-1",
						toolName: "completeOnboarding",
						input: {
							summary: "Active investor in AI and fintech",
							profile: {
								industryExpertise: ["AI", "Fintech"],
								connectionPreferences: "co-investors",
								socialStyle: "1:1 depth",
								geographicPreferences: ["San Francisco"],
								conversationTopics: ["market maps"],
								goals90d: "close two deals",
							},
						},
					}),
				},
				{
					label: "final assistant reply",
					assert: (options) => {
						expect(
							options.prompt.some((message) => message.role === "tool"),
						).toBe(true);
					},
					result: createTextResult(
						"Great — your onboarding profile is complete.",
					),
				},
			],
		});

		const repository = {
			save: vi.fn().mockResolvedValue("sim-result-001"),
			findById: vi.fn().mockResolvedValue(undefined),
		};

		const run = createRunSimulationTurn({
			clock: { now: () => new Date("2026-02-19T10:00:00.000Z") },
			logger: {
				debug: vi.fn(),
				info: vi.fn(),
				warn: vi.fn(),
				error: vi.fn(),
			},
			repository,
			languageModel: harness.model,
			branding: TEST_BRANDING,
		});

		const result = await run({
			adminUserId: asUserId("admin-user-001"),
			target: {
				name: "Jane Doe",
				email: "jane@example.com",
				externalRef: "ext-ref-1",
				externalSource: "attio",
			},
			enrichedFields: { Company: "Acme" },
			transcript: [{ role: "user", content: "Hi" }],
		});

		expect(result.outcome).toBe("completed");
		expect(repository.save).toHaveBeenCalledTimes(1);
		harness.assertComplete();
	});
});
