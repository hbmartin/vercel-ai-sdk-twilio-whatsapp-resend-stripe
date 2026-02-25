import type { UserId } from "@/modules/kernel/domain";
import { isAppError } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import {
	CandidateQueueDuplicateCandidateError,
	CandidateQueueEmptyError,
	CandidateQueueInvalidOrderError,
	CandidateQueueLimitExceededError,
	type ConsentAttemptId,
	ConsentRequestRetryableBeforeSendError,
	type ConsentWorkflowId,
	type IntroductionRequestId,
	IntroductionRequestNotFoundError,
	isWithinSendWindow,
	MAX_CANDIDATES_PER_QUEUE,
	MAX_CONSENT_REQUESTS_PER_RECIPIENT_PER_WEEK,
	nextSendWindowStart,
} from "../../domain";
import type {
	ConsentAttemptRecord,
	ConsentAttemptRepository,
} from "../ports/consent-attempt-repository";
import type { ConsentWorkflowRepository } from "../ports/consent-workflow-repository";
import type { IntroductionRequestRepository } from "../ports/introduction-request-repository";

export interface ApproveAndQueueCandidatesDependencies {
	consentWorkflowRepository: ConsentWorkflowRepository;
	consentAttemptRepository: ConsentAttemptRepository;
	introductionRequestRepository: IntroductionRequestRepository;
	requestConsentFromCandidate: (params: {
		attemptId: ConsentAttemptId;
	}) => Promise<void>;
	logger: Logger;
	clock: { now: () => Date };
}

export interface CandidateEntry {
	userId: UserId;
	rank: 1 | 2 | 3;
	editedIntro?: string | undefined;
	aiIntro?: string | undefined;
}

export interface ApproveAndQueueCandidatesParams {
	requestId: IntroductionRequestId;
	candidates: CandidateEntry[];
	adminUserId: UserId;
}

export type ApproveAndQueueCandidatesResult =
	| { outcome: "queued"; workflowId: ConsentWorkflowId }
	| { outcome: "rate_limited"; blockedCandidates: UserId[] }
	| { outcome: "conflict"; requestId: IntroductionRequestId };

const NON_TERMINAL_WORKFLOW_UNIQUE_INDEX =
	"IntroductionConsentWorkflow_nonTerminal_request_unique";

async function checkRateLimits(
	consentAttemptRepository: ConsentAttemptRepository,
	candidates: CandidateEntry[],
	now: Date,
): Promise<UserId[]> {
	const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
	const counts = await Promise.all(
		candidates.map((candidate) =>
			consentAttemptRepository.countRecentForRecipient({
				candidateUserId: candidate.userId,
				since: sevenDaysAgo,
			}),
		),
	);
	return candidates
		.map((candidate, index) => ({
			candidate,
			count: counts[index] ?? 0,
		}))
		.filter(({ count }) => count >= MAX_CONSENT_REQUESTS_PER_RECIPIENT_PER_WEEK)
		.map(({ candidate }) => candidate.userId);
}

function validateCandidates(candidates: CandidateEntry[]): void {
	if (candidates.length === 0) {
		throw new CandidateQueueEmptyError();
	}

	if (candidates.length > MAX_CANDIDATES_PER_QUEUE) {
		throw new CandidateQueueLimitExceededError(MAX_CANDIDATES_PER_QUEUE);
	}

	const ranks = candidates.map((candidate) => candidate.rank);
	const uniqueRanks = new Set<number>(ranks);
	if (uniqueRanks.size !== candidates.length) {
		throw new CandidateQueueInvalidOrderError();
	}

	for (let position = 1; position <= candidates.length; position += 1) {
		if (!uniqueRanks.has(position)) {
			throw new CandidateQueueInvalidOrderError();
		}
	}

	const candidateUserIds = new Set(
		candidates.map((candidate) => candidate.userId),
	);
	if (candidateUserIds.size !== candidates.length) {
		throw new CandidateQueueDuplicateCandidateError();
	}
}

function isNonTerminalWorkflowConflict(error: unknown): boolean {
	if (!isAppError(error) || error.code !== "database.error") {
		return false;
	}

	if (typeof error.cause !== "string") {
		return false;
	}

	return error.cause.includes(NON_TERMINAL_WORKFLOW_UNIQUE_INDEX);
}

async function assertRequestExists(
	repository: IntroductionRequestRepository,
	requestId: IntroductionRequestId,
): Promise<void> {
	const requestDetail = await repository.getDetail({ requestId });
	if (!requestDetail) {
		throw new IntroductionRequestNotFoundError();
	}
}

async function createWorkflowOrConflict(params: {
	consentWorkflowRepository: ConsentWorkflowRepository;
	requestId: IntroductionRequestId;
	adminUserId: UserId;
}): Promise<
	| { outcome: "conflict"; requestId: IntroductionRequestId }
	| { workflowId: ConsentWorkflowId }
> {
	try {
		const workflow = await params.consentWorkflowRepository.create({
			introductionRequestId: params.requestId,
			createdByAdminId: params.adminUserId,
		});
		return { workflowId: workflow.id };
	} catch (error) {
		if (isNonTerminalWorkflowConflict(error)) {
			return { outcome: "conflict", requestId: params.requestId };
		}
		throw error;
	}
}

function logInitialRequestFailure(params: {
	deps: ApproveAndQueueCandidatesDependencies;
	workflowId: ConsentWorkflowId;
	attemptId: ConsentAttemptId;
	error: unknown;
	retryableBeforeSend: boolean;
	fallbackScheduled: boolean;
	partiallyProcessed: boolean;
	queueSchedulingError?: unknown;
}): void {
	params.deps.logger.error({
		event: "consent_workflow.initial_request_failed",
		error:
			params.error instanceof Error
				? params.error.message
				: String(params.error),
		exception: params.error instanceof Error ? params.error : undefined,
		details: {
			workflowId: params.workflowId,
			attemptId: params.attemptId,
			retryableBeforeSend: params.retryableBeforeSend,
			fallbackScheduled: params.fallbackScheduled,
			partiallyProcessed: params.partiallyProcessed,
			queueSchedulingError:
				params.queueSchedulingError instanceof Error
					? params.queueSchedulingError.message
					: params.queueSchedulingError === undefined
						? undefined
						: String(params.queueSchedulingError),
		},
	});
}

async function dispatchFirstAttempt(
	deps: ApproveAndQueueCandidatesDependencies,
	workflowId: ConsentWorkflowId,
	firstAttempt: ConsentAttemptRecord,
	now: Date,
): Promise<void> {
	const queueForNextWindow = (): Promise<void> =>
		deps.consentWorkflowRepository.updateStatus({
			workflowId,
			status: "queue_pending",
			fields: {
				nextFollowUpAt: nextSendWindowStart(now),
				activeAttemptId: firstAttempt.id,
			},
		});

	if (!isWithinSendWindow(now)) {
		await queueForNextWindow();
		return;
	}

	try {
		await deps.requestConsentFromCandidate({
			attemptId: firstAttempt.id,
		});
	} catch (error) {
		const retryableBeforeSend =
			error instanceof ConsentRequestRetryableBeforeSendError;
		const partiallyProcessed = retryableBeforeSend
			? false
			: await wasAttemptPartiallyProcessed(deps, firstAttempt.id);
		const fallbackScheduled = retryableBeforeSend || !partiallyProcessed;

		if (fallbackScheduled) {
			try {
				await queueForNextWindow();
			} catch (queueSchedulingError) {
				logInitialRequestFailure({
					deps,
					workflowId,
					attemptId: firstAttempt.id,
					error,
					retryableBeforeSend,
					fallbackScheduled,
					partiallyProcessed,
					queueSchedulingError,
				});
				throw queueSchedulingError;
			}
		}

		logInitialRequestFailure({
			deps,
			workflowId,
			attemptId: firstAttempt.id,
			error,
			retryableBeforeSend,
			fallbackScheduled,
			partiallyProcessed,
		});
	}
}

async function wasAttemptPartiallyProcessed(
	deps: ApproveAndQueueCandidatesDependencies,
	attemptId: ConsentAttemptId,
): Promise<boolean> {
	const refreshed = await deps.consentAttemptRepository.getById({ attemptId });
	return refreshed !== undefined && refreshed.status !== "queued";
}

export function createApproveAndQueueCandidates(
	deps: ApproveAndQueueCandidatesDependencies,
) {
	return async function approveAndQueueCandidates(
		params: ApproveAndQueueCandidatesParams,
	): Promise<ApproveAndQueueCandidatesResult> {
		const now = deps.clock.now();

		validateCandidates(params.candidates);

		await assertRequestExists(
			deps.introductionRequestRepository,
			params.requestId,
		);

		const existing = await deps.consentWorkflowRepository.getActiveForRequest({
			requestId: params.requestId,
		});
		if (existing) {
			return { outcome: "conflict", requestId: params.requestId };
		}

		const blockedCandidates = await checkRateLimits(
			deps.consentAttemptRepository,
			params.candidates,
			now,
		);
		if (blockedCandidates.length > 0) {
			return { outcome: "rate_limited", blockedCandidates };
		}

		const workflowCreationResult = await createWorkflowOrConflict({
			consentWorkflowRepository: deps.consentWorkflowRepository,
			requestId: params.requestId,
			adminUserId: params.adminUserId,
		});
		if ("outcome" in workflowCreationResult) {
			return workflowCreationResult;
		}

		const sortedCandidates = [...params.candidates].sort(
			(a, b) => a.rank - b.rank,
		);

		const attempts = await deps.consentAttemptRepository.createBatch({
			attempts: sortedCandidates.map((candidate) => ({
				workflowId: workflowCreationResult.workflowId,
				candidateUserId: candidate.userId,
				position: candidate.rank,
				aiIntro: candidate.aiIntro,
				editedIntro: candidate.editedIntro,
			})),
		});

		const firstAttempt = attempts.find((attempt) => attempt.position === 1);
		if (firstAttempt) {
			await dispatchFirstAttempt(
				deps,
				workflowCreationResult.workflowId,
				firstAttempt,
				now,
			);
		}

		deps.logger.info({
			event: "consent_workflow.queued",
			details: {
				workflowId: workflowCreationResult.workflowId,
				requestId: params.requestId,
				candidateCount: params.candidates.length,
			},
		});

		return { outcome: "queued", workflowId: workflowCreationResult.workflowId };
	};
}
