import { ensureNonEmptyId } from "@/modules/kernel/domain";

declare const OnboardingSimulationResultIdBrand: unique symbol;

export type OnboardingSimulationResultId = string & {
	readonly [OnboardingSimulationResultIdBrand]: typeof OnboardingSimulationResultIdBrand;
};

export function asOnboardingSimulationResultId(
	id: string,
): OnboardingSimulationResultId {
	ensureNonEmptyId(id, "OnboardingSimulationResultId");
	return id as OnboardingSimulationResultId;
}
