import type { UserId } from "@/modules/kernel/domain";
import type { User } from "@/modules/users";
import {
	type IntroductionOriginalMessage,
	type IntroductionRequestId,
	IntroductionRequestNotFoundError,
} from "../../domain";
import type { IntroductionRepository } from "../ports/introduction-repository";
import type { IntroductionRequestRepository } from "../ports/introduction-request-repository";

export interface IntroductionRequestDetailCandidateMapItem {
	candidateUserId: UserId;
	introducedAt: Date;
}

export interface GetIntroductionRequestDetailResult {
	requestId: IntroductionRequestId;
	requester: User;
	originalMessages: readonly IntroductionOriginalMessage[];
	structuredCriteria: Record<string, unknown>;
	notes: string | null;
	createdAt: Date;
	introsMade: number;
	introducedCandidates: IntroductionRequestDetailCandidateMapItem[];
	requesterExternalAttributes: Record<string, string> | undefined;
}

export interface GetIntroductionRequestDetailDependencies {
	introductionRequestRepository: IntroductionRequestRepository;
	introductionRepository: IntroductionRepository;
	resolveExternalAttributes: (
		user: User,
	) => Promise<Record<string, string> | undefined>;
}

export function createGetIntroductionRequestDetail(
	dependencies: GetIntroductionRequestDetailDependencies,
) {
	return async function getIntroductionRequestDetail(params: {
		requestId: IntroductionRequestId;
	}) {
		const detail = await dependencies.introductionRequestRepository.getDetail({
			requestId: params.requestId,
		});
		if (!detail) {
			throw new IntroductionRequestNotFoundError();
		}

		const introducedCandidates =
			await dependencies.introductionRepository.listIntroducedCandidatesForRequester(
				{
					requesterUserId: detail.request.requesterUserId,
				},
			);

		return {
			requestId: detail.request.id,
			requester: detail.requester,
			originalMessages: detail.request.originalMessages,
			structuredCriteria: detail.request.structuredCriteria,
			notes: detail.request.notes,
			createdAt: detail.request.createdAt,
			introsMade: detail.introsMade,
			introducedCandidates,
			requesterExternalAttributes: await dependencies.resolveExternalAttributes(
				detail.requester,
			),
		} satisfies GetIntroductionRequestDetailResult;
	};
}
