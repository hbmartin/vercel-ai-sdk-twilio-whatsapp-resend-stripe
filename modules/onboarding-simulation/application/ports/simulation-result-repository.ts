import type { UserId } from "@/modules/kernel/domain";
import type { OnboardingProfile } from "@/modules/users";
import type {
	OnboardingSimulationResult,
	OnboardingSimulationResultId,
	OnboardingSimulationTarget,
} from "../../domain";

export interface SaveSimulationResultParams {
	adminUserId: UserId;
	target: OnboardingSimulationTarget;
	profile: OnboardingProfile;
	summary: string;
	enrichedFields: Record<string, string> | undefined;
	createdAt: string;
}

export interface SimulationResultRepository {
	save: (
		params: SaveSimulationResultParams,
	) => Promise<OnboardingSimulationResultId>;
	findById: (
		id: OnboardingSimulationResultId,
	) => Promise<OnboardingSimulationResult | undefined>;
}
