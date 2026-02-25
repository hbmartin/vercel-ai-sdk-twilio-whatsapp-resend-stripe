import type { UserId } from "@/modules/kernel/domain";
import type { IntroductionId, IntroductionRequestId } from "../../domain";

export interface IntroductionRecord {
	id: IntroductionId;
	requestId: IntroductionRequestId;
	createdByAdminId: UserId | undefined;
	user1Id: UserId;
	user2Id: UserId;
	aiIntro: string;
	editedIntro: string;
	user1EmailId: string | null;
	user2EmailId: string | null;
	createdAt: Date;
	promptVersion: number;
}

export interface ReserveIntroductionParams {
	requestId: IntroductionRequestId;
	createdByAdminId: UserId;
	user1Id: UserId;
	user2Id: UserId;
	aiIntro: string;
	editedIntro: string;
	promptVersion: number;
}

export type ReserveIntroductionResult =
	| {
			outcome: "created";
			introduction: IntroductionRecord;
	  }
	| {
			outcome: "conflict";
			introducedAt: Date;
	  };

export interface IntroducedCandidate {
	candidateUserId: UserId;
	introducedAt: Date;
}

export interface IntroductionRepository {
	reserve: (
		params: ReserveIntroductionParams,
	) => Promise<ReserveIntroductionResult>;
	getByPair: (params: {
		user1Id: UserId;
		user2Id: UserId;
	}) => Promise<IntroductionRecord | null>;
	updateEmailIds: (params: {
		introductionId: IntroductionId;
		user1EmailId?: string | undefined;
		user2EmailId?: string | undefined;
	}) => Promise<void>;
	updateIntroText: (params: {
		introductionId: IntroductionId;
		aiIntro: string;
		editedIntro: string;
	}) => Promise<void>;
	listIntroducedCandidatesForRequester: (params: {
		requesterUserId: UserId;
		candidateUserIds?: UserId[] | undefined;
	}) => Promise<IntroducedCandidate[]>;
}
