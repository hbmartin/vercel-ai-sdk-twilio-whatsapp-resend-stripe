import "server-only";

import type { LanguageModelV3 } from "@ai-sdk/provider";
import type { OnboardingBranding } from "@/modules/ai";
import { myProvider } from "@/modules/ai/config/providers";
import { brandName } from "@/modules/branding";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { getAvatarName } from "@/modules/kernel/config/avatar";
import { getMongoDb } from "@/modules/kernel/infrastructure/mongodb/client";
import type {
	OnboardingSimulationUseCases,
	SimulationResultRepository,
} from "@/modules/onboarding-simulation";
import { createOnboardingSimulationUseCases } from "@/modules/onboarding-simulation/factory";
import { createSimulationResultRepositoryMongodb } from "@/modules/onboarding-simulation/infrastructure/mongodb/simulation-result-repository-mongodb";
import { getDefaultClock } from "./clock";
import { getObservability } from "./observability";
import { createCachedFactory } from "./shared/singleton";

export interface OnboardingSimulationOverrides {
	clock?: Clock;
	repository?: SimulationResultRepository;
	languageModel?: LanguageModelV3;
	branding?: OnboardingBranding;
}

function createOnboardingSimulationUseCasesWithDefaults(
	overrides: OnboardingSimulationOverrides = {},
): OnboardingSimulationUseCases {
	const observability = getObservability();

	const repository: SimulationResultRepository =
		overrides.repository ??
		createSimulationResultRepositoryMongodb({
			db: getMongoDb(),
			logger: observability.createLogger("onboarding-simulation.repository"),
		});

	const branding: OnboardingBranding = overrides.branding ?? {
		brandName: brandName ?? "App",
		avatarName: getAvatarName(),
	};

	return createOnboardingSimulationUseCases({
		clock: overrides.clock ?? getDefaultClock(),
		logger: observability.createLogger("onboarding-simulation"),
		repository,
		languageModel:
			overrides.languageModel ?? myProvider.languageModel("chat-model"),
		branding,
	});
}

export const getOnboardingSimulationUseCases = createCachedFactory<
	OnboardingSimulationUseCases,
	OnboardingSimulationOverrides
>(createOnboardingSimulationUseCasesWithDefaults);
