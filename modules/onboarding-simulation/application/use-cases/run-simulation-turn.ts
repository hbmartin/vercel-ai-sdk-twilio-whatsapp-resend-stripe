import type { LanguageModelV3 } from "@ai-sdk/provider";
import { generateText, type ModelMessage, stepCountIs, tool } from "ai";
import {
	buildOnboardingSystemPrompt,
	COMPLETE_ONBOARDING_TOOL_DESCRIPTION,
	completeOnboardingInputSchema,
	type OnboardingBranding,
} from "@/modules/ai";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { UserId } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import type { OnboardingProfile } from "@/modules/users";
import type {
	OnboardingSimulationResultId,
	OnboardingSimulationTarget,
} from "../../domain";
import type { SimulationResultRepository } from "../ports/simulation-result-repository";

const SIMULATION_TIMEOUT_MS = 45_000;
const SIMULATION_MAX_RETRIES = 2;
const ONBOARDING_COMPLETE_FALLBACK =
	"Your profile is all set. I'll use what you shared to tailor your invites, introductions, and opportunities.";

export interface RunSimulationTurnDependencies {
	clock: Clock;
	logger: Logger;
	repository: SimulationResultRepository;
	languageModel: LanguageModelV3;
	branding: OnboardingBranding;
}

export interface RunSimulationTurnParams {
	adminUserId: UserId;
	target: OnboardingSimulationTarget;
	enrichedFields: Record<string, string> | undefined;
	transcript: ModelMessage[];
}

interface CompletionPayload {
	resultId: OnboardingSimulationResultId;
	summary: string;
	profile: OnboardingProfile;
}

export type SimulationTurnResult =
	| { outcome: "reply"; text: string }
	| {
			outcome: "completed";
			text: string;
			resultId: OnboardingSimulationResultId;
			summary: string;
			profile: OnboardingProfile;
	  }
	| { outcome: "error"; error: string };

interface ToolContext {
	completionPayload: CompletionPayload | undefined;
}

function createSimulationTool(
	deps: RunSimulationTurnDependencies,
	params: RunSimulationTurnParams,
	ctx: ToolContext,
) {
	return tool({
		description: COMPLETE_ONBOARDING_TOOL_DESCRIPTION,
		inputSchema: completeOnboardingInputSchema,
		execute: async (input) => {
			try {
				const resultId = await deps.repository.save({
					adminUserId: params.adminUserId,
					target: params.target,
					profile: input.profile,
					summary: input.summary,
					enrichedFields: params.enrichedFields,
					createdAt: deps.clock.now().toISOString(),
				});
				ctx.completionPayload = {
					resultId,
					summary: input.summary,
					profile: input.profile,
				};
				return { outcome: "saved" as const };
			} catch (error) {
				deps.logger.error({
					event: "onboarding_simulation.tool.save_failed",
					error: error instanceof Error ? error.message : String(error),
				});
				return {
					outcome: "error" as const,
					error: error instanceof Error ? error.message : "Unknown error",
				};
			}
		},
		toModelOutput: ({ output }) => ({
			type: "text" as const,
			value:
				output.outcome === "saved"
					? "Onboarding profile saved successfully. The member is now fully onboarded."
					: "Error saving onboarding profile.",
		}),
	});
}

export function createRunSimulationTurn(deps: RunSimulationTurnDependencies) {
	return async function runSimulationTurn(
		params: RunSimulationTurnParams,
	): Promise<SimulationTurnResult> {
		const systemPrompt = buildOnboardingSystemPrompt(
			{
				userName: params.target.name,
				userEmail: params.target.email,
				enrichedFields: params.enrichedFields,
			},
			deps.branding,
		);

		const ctx: ToolContext = { completionPayload: undefined };

		try {
			const result = await generateText({
				model: deps.languageModel,
				system: systemPrompt,
				messages: params.transcript,
				tools: {
					completeOnboarding: createSimulationTool(deps, params, ctx),
				},
				stopWhen: stepCountIs(5),
				maxRetries: SIMULATION_MAX_RETRIES,
				abortSignal: AbortSignal.timeout(SIMULATION_TIMEOUT_MS),
			});

			if (ctx.completionPayload) {
				return {
					outcome: "completed",
					text: result.text || ONBOARDING_COMPLETE_FALLBACK,
					resultId: ctx.completionPayload.resultId,
					summary: ctx.completionPayload.summary,
					profile: ctx.completionPayload.profile,
				};
			}

			return { outcome: "reply", text: result.text || "..." };
		} catch (error) {
			deps.logger.error({
				event: "onboarding_simulation.turn.failed",
				error: error instanceof Error ? error.message : String(error),
			});
			return { outcome: "error", error: "AI generation failed" };
		}
	};
}
