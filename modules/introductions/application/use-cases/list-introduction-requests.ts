import type {
	IntroductionRequestListItem,
	IntroductionRequestRepository,
} from "../ports/introduction-request-repository";

export interface ListIntroductionRequestsDependencies {
	introductionRequestRepository: IntroductionRequestRepository;
}

export interface ListIntroductionRequestsParams {
	openOnly: boolean;
}

export function createListIntroductionRequests(
	dependencies: ListIntroductionRequestsDependencies,
) {
	return function listIntroductionRequests(
		params: ListIntroductionRequestsParams,
	): Promise<IntroductionRequestListItem[]> {
		return dependencies.introductionRequestRepository.list({
			openOnly: params.openOnly,
		});
	};
}
