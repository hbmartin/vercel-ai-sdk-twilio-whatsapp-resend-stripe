import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OnboardingBranding } from "@/modules/ai";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { UserId } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import type { SimulationResultRepository } from "@/modules/onboarding-simulation/application/ports/simulation-result-repository";
import type { OnboardingSimulationTarget } from "@/modules/onboarding-simulation/domain";
import type { OnboardingSimulationResultId } from "@/modules/onboarding-simulation/domain/ids";

const { mockGenerateText, mockBuildOnboardingSystemPrompt } = vi.hoisted(
	() => ({
		mockGenerateText: vi.fn(),
		mockBuildOnboardingSystemPrompt: vi.fn().mockReturnValue("system-prompt"),
	}),
);

vi.mock("ai", async (importOriginal) => {
	const actual = await importOriginal<typeof import("ai")>();
	return {
		...actual,
		generateText: mockGenerateText,
	};
});

vi.mock("@/modules/ai", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@/modules/ai")>();
	return {
		...actual,
		buildOnboardingSystemPrompt: mockBuildOnboardingSystemPrompt,
	};
});

import { createRunSimulationTurn } from "@/modules/onboarding-simulation/application/use-cases/run-simulation-turn";

const NOW = new Date("2026-02-19T10:00:00.000Z");
const RESULT_ID = "sim-result-001" as never as OnboardingSimulationResultId;
const ADMIN_USER_ID = "admin-user-001" as never as UserId;

const TEST_TARGET: OnboardingSimulationTarget = {
	name: "Jane Doe",
	email: "jane@example.com",
	externalRef: "ext-ref-1",
	externalSource: "attio",
};

const TEST_PROFILE = {
	industryExpertise: ["AI", "Fintech"],
	connectionPreferences: "Looking for co-investors",
	socialStyle: "1:1 depth",
	geographicPreferences: ["San Francisco", "New York"],
	conversationTopics: ["AI safety", "Startup funding"],
	goals90d: "Close Series A",
};

function buildClock(): Clock {
	return { now: vi.fn().mockReturnValue(NOW) };
}

function buildLogger(): Logger {
	return {
		debug: vi.fn(),
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
	};
}

function buildRepository(
	overrides: Partial<SimulationResultRepository> = {},
): SimulationResultRepository {
	return {
		save: vi.fn().mockResolvedValue(RESULT_ID),
		findById: vi.fn().mockResolvedValue(undefined),
		...overrides,
	};
}

const TEST_BRANDING: OnboardingBranding = {
	brandName: "TestBrand",
	avatarName: "TestAvatar",
};

function buildDeps(
	overrides: {
		clock?: Clock;
		logger?: Logger;
		repository?: SimulationResultRepository;
	} = {},
) {
	return {
		clock: overrides.clock ?? buildClock(),
		logger: overrides.logger ?? buildLogger(),
		repository: overrides.repository ?? buildRepository(),
		languageModel: {} as never,
		branding: TEST_BRANDING,
	};
}

function buildParams(
	overrides: { enrichedFields?: Record<string, string> } = {},
) {
	return {
		adminUserId: ADMIN_USER_ID,
		target: TEST_TARGET,
		enrichedFields: overrides.enrichedFields,
		transcript: [{ role: "user" as const, content: "Hello" }],
	};
}

describe("createRunSimulationTurn", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('returns "reply" when AI generates text without calling the tool', async () => {
		mockGenerateText.mockResolvedValue({ text: "What industry are you in?" });

		const deps = buildDeps();
		const run = createRunSimulationTurn(deps);
		const result = await run(buildParams());

		expect(result).toEqual({
			outcome: "reply",
			text: "What industry are you in?",
		});
		expect(deps.repository.save).not.toHaveBeenCalled();
	});

	it('returns "reply" with fallback text when AI returns empty text and no tool call', async () => {
		mockGenerateText.mockResolvedValue({ text: "" });

		const run = createRunSimulationTurn(buildDeps());
		const result = await run(buildParams());

		expect(result).toEqual({ outcome: "reply", text: "..." });
	});

	it('returns "completed" with resultId when AI calls completeOnboarding tool', async () => {
		const repository = buildRepository();

		mockGenerateText.mockImplementation(
			async (params: {
				tools: {
					completeOnboarding: {
						execute: (
							input: { profile: typeof TEST_PROFILE; summary: string },
							opts: { toolCallId: string },
						) => Promise<{ outcome: string }>;
					};
				};
			}) => {
				await params.tools.completeOnboarding.execute(
					{
						profile: TEST_PROFILE,
						summary: "Active investor in AI and Fintech",
					},
					{ toolCallId: "call-001" },
				);
				return { text: "Welcome aboard!" };
			},
		);

		const run = createRunSimulationTurn(buildDeps({ repository }));
		const result = await run(buildParams());

		expect(result).toEqual({
			outcome: "completed",
			text: "Welcome aboard!",
			resultId: RESULT_ID,
			summary: "Active investor in AI and Fintech",
			profile: TEST_PROFILE,
		});
	});

	it("returns completed with fallback text when AI returns empty text after tool call", async () => {
		mockGenerateText.mockImplementation(
			async (params: {
				tools: {
					completeOnboarding: {
						execute: (
							input: { profile: typeof TEST_PROFILE; summary: string },
							opts: { toolCallId: string },
						) => Promise<{ outcome: string }>;
					};
				};
			}) => {
				await params.tools.completeOnboarding.execute(
					{ profile: TEST_PROFILE, summary: "Summary" },
					{ toolCallId: "call-002" },
				);
				return { text: "" };
			},
		);

		const run = createRunSimulationTurn(buildDeps());
		const result = await run(buildParams());

		expect(result.outcome).toBe("completed");
		if (result.outcome === "completed") {
			expect(result.text).toBe(
				"Your profile is all set. I'll use what you shared to tailor your invites, introductions, and opportunities.",
			);
		}
	});

	it('returns "error" when generateText throws', async () => {
		mockGenerateText.mockRejectedValue(new Error("API rate limit exceeded"));

		const logger = buildLogger();
		const run = createRunSimulationTurn(buildDeps({ logger }));
		const result = await run(buildParams());

		expect(result).toEqual({
			outcome: "error",
			error: "AI generation failed",
		});
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "onboarding_simulation.turn.failed",
				error: "API rate limit exceeded",
			}),
		);
	});

	it("passes correct system prompt parameters", async () => {
		mockGenerateText.mockResolvedValue({ text: "Hi there" });

		const enrichedFields = { Company: "Acme Corp", Role: "CEO" };
		const run = createRunSimulationTurn(buildDeps());
		await run(buildParams({ enrichedFields }));

		expect(mockBuildOnboardingSystemPrompt).toHaveBeenCalledWith(
			{
				userName: TEST_TARGET.name,
				userEmail: TEST_TARGET.email,
				enrichedFields,
			},
			TEST_BRANDING,
		);
	});

	it("passes system prompt result and transcript to generateText", async () => {
		mockBuildOnboardingSystemPrompt.mockReturnValue("custom-system-prompt");
		mockGenerateText.mockResolvedValue({ text: "Response" });

		const params = buildParams();
		const run = createRunSimulationTurn(buildDeps());
		await run(params);

		expect(mockGenerateText).toHaveBeenCalledWith(
			expect.objectContaining({
				system: "custom-system-prompt",
				messages: params.transcript,
			}),
		);
	});

	it("calls repository.save with correct params on completion", async () => {
		const clock = buildClock();
		const repository = buildRepository();

		mockGenerateText.mockImplementation(
			async (params: {
				tools: {
					completeOnboarding: {
						execute: (
							input: { profile: typeof TEST_PROFILE; summary: string },
							opts: { toolCallId: string },
						) => Promise<{ outcome: string }>;
					};
				};
			}) => {
				await params.tools.completeOnboarding.execute(
					{ profile: TEST_PROFILE, summary: "Investor summary" },
					{ toolCallId: "call-003" },
				);
				return { text: "All set!" };
			},
		);

		const enrichedFields = { Company: "Acme Corp" };
		const run = createRunSimulationTurn(buildDeps({ clock, repository }));
		await run(buildParams({ enrichedFields }));

		expect(repository.save).toHaveBeenCalledWith({
			adminUserId: ADMIN_USER_ID,
			target: TEST_TARGET,
			profile: TEST_PROFILE,
			summary: "Investor summary",
			enrichedFields,
			createdAt: NOW.toISOString(),
		});
	});

	it("logs and returns tool error outcome when repository.save fails during tool execution", async () => {
		const logger = buildLogger();
		const repository = buildRepository({
			save: vi.fn().mockRejectedValue(new Error("DB connection lost")),
		});

		mockGenerateText.mockImplementation(
			async (params: {
				tools: {
					completeOnboarding: {
						execute: (
							input: { profile: typeof TEST_PROFILE; summary: string },
							opts: { toolCallId: string },
						) => Promise<{ outcome: string }>;
					};
				};
			}) => {
				await params.tools.completeOnboarding.execute(
					{ profile: TEST_PROFILE, summary: "Summary" },
					{ toolCallId: "call-004" },
				);
				return { text: "Done!" };
			},
		);

		const run = createRunSimulationTurn(buildDeps({ logger, repository }));
		const result = await run(buildParams());

		// Tool error is caught internally; completionPayload stays undefined so result is "reply"
		expect(result.outcome).toBe("reply");
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "onboarding_simulation.tool.save_failed",
				error: "DB connection lost",
			}),
		);
	});

	it("passes maxRetries and abort signal to generateText", async () => {
		mockGenerateText.mockResolvedValue({ text: "Hi" });

		const run = createRunSimulationTurn(buildDeps());
		await run(buildParams());

		expect(mockGenerateText).toHaveBeenCalledWith(
			expect.objectContaining({
				maxRetries: 2,
				abortSignal: expect.any(AbortSignal),
			}),
		);
	});
});
