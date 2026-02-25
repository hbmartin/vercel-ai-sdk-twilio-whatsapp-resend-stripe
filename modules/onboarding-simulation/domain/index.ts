import type { UserId } from "@/modules/kernel/domain";
import type { OnboardingProfile } from "@/modules/users";
import type { OnboardingSimulationResultId } from "./ids";

export type { OnboardingSimulationResultId } from "./ids";

export interface OnboardingSimulationTarget {
	name: string;
	email: string;
	externalRef: string;
	externalSource: string;
}

export interface OnboardingSimulationResult {
	id: OnboardingSimulationResultId;
	adminUserId: UserId;
	target: OnboardingSimulationTarget;
	profile: OnboardingProfile;
	summary: string;
	enrichedFields: Record<string, string> | undefined;
	createdAt: string;
}
