import type { UserId } from "@/modules/kernel/domain";
import type { User } from "@/modules/users";
import type {
	IntroductionOriginalMessage,
	IntroductionRequestId,
	IntroductionStructuredCriteria,
} from "../../domain";

export interface CreateIntroductionRequestParams {
	requesterUserId: UserId;
	originalMessages: IntroductionOriginalMessage[];
	structuredCriteria: IntroductionStructuredCriteria;
	notes?: string | undefined;
}

export interface IntroductionRequestRecord {
	id: IntroductionRequestId;
	requesterUserId: UserId;
	originalMessages: IntroductionOriginalMessage[];
	structuredCriteria: IntroductionStructuredCriteria;
	notes: string | null;
	createdAt: Date;
	updatedAt: Date;
}

export interface IntroductionRequestListItem {
	id: IntroductionRequestId;
	requesterUserId: UserId;
	requesterName: string;
	requestSummary: string;
	introsMade: number;
	createdAt: Date;
}

export interface IntroductionRequestDetail {
	request: IntroductionRequestRecord;
	requester: User;
	introsMade: number;
}

export interface IntroductionRequestRepository {
	create: (
		params: CreateIntroductionRequestParams,
	) => Promise<IntroductionRequestRecord>;
	countOpenRequestsByRequester: (params: {
		requesterUserId: UserId;
	}) => Promise<number>;
	list: (params: {
		openOnly: boolean;
		requesterUserId?: UserId | undefined;
	}) => Promise<IntroductionRequestListItem[]>;
	getDetail: (params: {
		requestId: IntroductionRequestId;
	}) => Promise<IntroductionRequestDetail | null>;
}
