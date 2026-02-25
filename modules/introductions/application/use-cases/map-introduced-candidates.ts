import type { UserId } from "@/modules/kernel/domain";
import type { IntroductionRepository } from "../ports/introduction-repository";

export interface CandidateWithUserId {
	id: UserId;
}

export async function buildIntroducedAtMapForCandidates(params: {
	introductionRepository: IntroductionRepository;
	requesterUserId: UserId;
	candidates: CandidateWithUserId[];
}): Promise<Map<UserId, Date>> {
	const introducedCandidates =
		await params.introductionRepository.listIntroducedCandidatesForRequester({
			requesterUserId: params.requesterUserId,
			candidateUserIds: params.candidates.map((candidate) => candidate.id),
		});

	return new Map<UserId, Date>(
		introducedCandidates.map((candidate) => [
			candidate.candidateUserId,
			candidate.introducedAt,
		]),
	);
}

export function mapCandidatesWithIntroducedDate<
	T extends CandidateWithUserId,
>(params: {
	candidates: T[];
	introducedAtMap: ReadonlyMap<UserId, Date>;
}): Array<{
	user: T;
	introducedAt: Date | null;
}> {
	return params.candidates.map((candidate) => ({
		user: candidate,
		introducedAt: params.introducedAtMap.get(candidate.id) ?? null,
	}));
}
