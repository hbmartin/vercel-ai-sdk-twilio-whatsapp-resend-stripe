import { AppError } from "@/modules/kernel/domain";
import type { ConsentAttemptId } from "./consent-ids";

export class ConsentWorkflowNotFoundError extends AppError {
	constructor() {
		super({
			code: "introductions.consent_workflow_not_found",
			message: "Consent workflow not found.",
			category: "not_found",
		});
		this.name = "ConsentWorkflowNotFoundError";
	}
}

export class ConsentAttemptNotFoundError extends AppError {
	constructor() {
		super({
			code: "introductions.consent_attempt_not_found",
			message: "Consent attempt not found.",
			category: "not_found",
		});
		this.name = "ConsentAttemptNotFoundError";
	}
}

export class ConsentRateLimitExceededError extends AppError {
	constructor(candidateUserId: string) {
		super({
			code: "introductions.consent_rate_limit_exceeded",
			message: "Too many consent requests sent to this recipient recently.",
			category: "rate_limit",
			details: { candidateUserId },
		});
		this.name = "ConsentRateLimitExceededError";
	}
}

export class NoActiveCandidateError extends AppError {
	constructor() {
		super({
			code: "introductions.no_active_candidate",
			message: "No active candidate in the consent queue.",
			category: "bad_request",
		});
		this.name = "NoActiveCandidateError";
	}
}

export class WorkflowAlreadyExistsError extends AppError {
	constructor(requestId: string) {
		super({
			code: "introductions.workflow_already_exists",
			message:
				"An active consent workflow already exists for this introduction request.",
			category: "conflict",
			details: { requestId },
		});
		this.name = "WorkflowAlreadyExistsError";
	}
}

export class CandidateQueueLimitExceededError extends AppError {
	constructor(maxCandidates: number) {
		super({
			code: "introductions.candidate_queue_limit_exceeded",
			message: `Maximum ${maxCandidates} candidates per queue`,
			category: "bad_request",
			details: { maxCandidates },
		});
		this.name = "CandidateQueueLimitExceededError";
	}
}

export class CandidateQueueEmptyError extends AppError {
	constructor() {
		super({
			code: "introductions.candidate_queue_empty",
			message: "At least one candidate is required in the consent queue.",
			category: "bad_request",
		});
		this.name = "CandidateQueueEmptyError";
	}
}

export class CandidateQueueInvalidOrderError extends AppError {
	constructor() {
		super({
			code: "introductions.candidate_queue_invalid_order",
			message: "Candidate ranks must be unique and start at 1 with no gaps.",
			category: "bad_request",
		});
		this.name = "CandidateQueueInvalidOrderError";
	}
}

export class CandidateQueueDuplicateCandidateError extends AppError {
	constructor() {
		super({
			code: "introductions.candidate_queue_duplicate_candidate",
			message: "A candidate can only appear once in the consent queue.",
			category: "bad_request",
		});
		this.name = "CandidateQueueDuplicateCandidateError";
	}
}

export class OutsideSendWindowError extends AppError {
	constructor() {
		super({
			code: "introductions.outside_send_window",
			message: "Cannot send messages outside the send window (9am-9pm PST).",
			category: "bad_request",
		});
		this.name = "OutsideSendWindowError";
	}
}

export class ConsentRequestRetryableBeforeSendError extends AppError {
	constructor(options: {
		attemptId: ConsentAttemptId;
		cause: unknown;
	}) {
		super({
			code: "introductions.consent_request_retryable_before_send",
			message:
				"Consent request failed before message dispatch and can be retried.",
			category: "system",
			cause: options.cause,
			details: { attemptId: options.attemptId },
		});
		this.name = "ConsentRequestRetryableBeforeSendError";
	}
}
