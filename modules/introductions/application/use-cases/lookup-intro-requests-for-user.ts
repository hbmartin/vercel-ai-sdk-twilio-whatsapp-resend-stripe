import type { UserId } from "@/modules/kernel/domain";
import type { ConsentWorkflowRepository } from "../ports/consent-workflow-repository";
import type { IntroductionRequestRepository } from "../ports/introduction-request-repository";

const WORKFLOW_LOOKUP_BATCH_SIZE = 10;

export interface LookupIntroRequestsForUserDependencies {
	introductionRequestRepository: IntroductionRequestRepository;
	consentWorkflowRepository: ConsentWorkflowRepository;
}

interface IntroRequestSummary {
	requestId: string;
	summary: string;
	introsMade: number;
	createdAt: string;
	workflowStatus?: string | undefined;
}

export interface LookupIntroRequestsForUserResult {
	requests: IntroRequestSummary[];
}

export function createLookupIntroRequestsForUser(
	deps: LookupIntroRequestsForUserDependencies,
) {
	return async function lookupIntroRequestsForUser(params: {
		userId: UserId;
	}): Promise<LookupIntroRequestsForUserResult> {
		const userRequests = await deps.introductionRequestRepository.list({
			openOnly: false,
			requesterUserId: params.userId,
		});

		const startIndexes = Array.from(
			{ length: Math.ceil(userRequests.length / WORKFLOW_LOOKUP_BATCH_SIZE) },
			(_, index) => index * WORKFLOW_LOOKUP_BATCH_SIZE,
		);

		const requests = await startIndexes.reduce<Promise<IntroRequestSummary[]>>(
			async (requestsPromise, startIndex) => {
				const accumulatedRequests = await requestsPromise;
				const batch = userRequests.slice(
					startIndex,
					startIndex + WORKFLOW_LOOKUP_BATCH_SIZE,
				);
				const batchResults = await Promise.all(
					batch.map(async (req) => {
						const workflow =
							await deps.consentWorkflowRepository.getActiveForRequest({
								requestId: req.id,
							});
						return {
							requestId: req.id,
							summary: req.requestSummary,
							introsMade: req.introsMade,
							createdAt: req.createdAt.toISOString(),
							workflowStatus: workflow?.status,
						};
					}),
				);
				return [...accumulatedRequests, ...batchResults];
			},
			Promise.resolve([]),
		);

		return { requests };
	};
}
