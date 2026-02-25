import type { IntroductionStructuredCriteria } from "../../domain";

export interface MutualIntroDraftContext {
	requestMessage: string;
	structuredCriteria: IntroductionStructuredCriteria;
	requesterName: string;
	candidateName: string;
	requesterProfile: Record<string, unknown>;
	candidateProfile: Record<string, unknown>;
}

export interface MutualIntroDraftGenerator {
	generateDraft: (params: MutualIntroDraftContext) => Promise<string>;
}
