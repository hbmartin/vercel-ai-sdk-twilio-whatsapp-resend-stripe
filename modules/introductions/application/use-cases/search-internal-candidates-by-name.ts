import type { UserId } from "@/modules/kernel/domain";
import type { User } from "@/modules/users";
import type { IntroductionCandidateRepository } from "../ports/introduction-candidate-repository";
import type { IntroductionRepository } from "../ports/introduction-repository";
import {
	buildIntroducedAtMapForCandidates,
	mapCandidatesWithIntroducedDate,
} from "./map-introduced-candidates";

export interface CandidateSearchItem {
	user: User;
	introducedAt: Date | null;
}

export interface SearchInternalCandidatesByNameDependencies {
	introductionCandidateRepository: IntroductionCandidateRepository;
	introductionRepository: IntroductionRepository;
}

export interface SearchInternalCandidatesByNameParams {
	requesterUserId: UserId;
	query: string;
	limit?: number | undefined;
}

export function createSearchInternalCandidatesByName(
	dependencies: SearchInternalCandidatesByNameDependencies,
) {
	return async function searchInternalCandidatesByName(
		params: SearchInternalCandidatesByNameParams,
	): Promise<CandidateSearchItem[]> {
		const candidates =
			await dependencies.introductionCandidateRepository.searchInternalByName({
				query: params.query,
				limit: params.limit ?? 20,
				excludeUserId: params.requesterUserId,
			});
		if (candidates.length === 0) {
			return [];
		}

		const introducedAtMap = await buildIntroducedAtMapForCandidates({
			introductionRepository: dependencies.introductionRepository,
			requesterUserId: params.requesterUserId,
			candidates,
		});

		return mapCandidatesWithIntroducedDate({
			candidates,
			introducedAtMap,
		});
	};
}
