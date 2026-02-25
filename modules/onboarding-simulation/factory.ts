import type { LanguageModelV3 } from "@ai-sdk/provider";
import type { OnboardingBranding } from "@/modules/ai";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { Logger } from "@/modules/kernel/observability";
import type { SimulationResultRepository } from "./application/ports/simulation-result-repository";
import { createRunSimulationTurn } from "./application/use-cases/run-simulation-turn";

export interface OnboardingSimulationUseCases {
	runSimulationTurn: ReturnType<typeof createRunSimulationTurn>;
}

export interface OnboardingSimulationDependencies {
	clock: Clock;
	logger: Logger;
	repository: SimulationResultRepository;
	languageModel: LanguageModelV3;
	branding: OnboardingBranding;
}

export function createOnboardingSimulationUseCases(
	deps: OnboardingSimulationDependencies,
): OnboardingSimulationUseCases {
	return {
		runSimulationTurn: createRunSimulationTurn({
			clock: deps.clock,
			logger: deps.logger,
			repository: deps.repository,
			languageModel: deps.languageModel,
			branding: deps.branding,
		}),
	};
}
