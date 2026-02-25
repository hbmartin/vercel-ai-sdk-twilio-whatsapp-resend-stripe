import {
	CONNECTION_CHECK_FOLLOW_UP_INTERVALS_HOURS,
	FEEDBACK_FOLLOW_UP_INTERVALS_HOURS,
	FOLLOW_UP_INTERVALS_HOURS,
	MAX_FOLLOW_UP_ATTEMPTS,
} from "@/modules/introductions/domain/consent-policy";
import {
	DEFAULT_DELIVERY_TIMING_PREFERENCE,
	isWithinDeliveryWindow,
	nextDeliveryWindowStart,
} from "@/modules/introductions/domain/delivery-timing";

export const ATTEMPT_STATES = [
	"queued",
	"requested_whatsapp",
	"requested_email_fallback",
	"consented",
	"declined_no",
	"declined_not_this_type",
	"timed_out",
	"canceled",
] as const;

export type AttemptState = (typeof ATTEMPT_STATES)[number];

export const WORKFLOW_STATES = [
	"queue_pending",
	"awaiting_candidate_response",
	"consent_obtained",
	"intro_sent",
	"awaiting_connection_confirmation",
	"awaiting_feedback",
	"feedback_received",
	"closed_feedback_incomplete",
	"queue_exhausted_admin_review",
	"closed_no_response",
] as const;

export type WorkflowState = (typeof WORKFLOW_STATES)[number];

export const PARTICIPANT_FEEDBACK_STATUSES = [
	"pending",
	"submitted",
	"timed_out",
] as const;

export type ParticipantFeedbackStatus =
	(typeof PARTICIPANT_FEEDBACK_STATUSES)[number];

const TERMINAL_ATTEMPT_STATES: ReadonlySet<AttemptState> = new Set([
	"consented",
	"declined_no",
	"declined_not_this_type",
	"timed_out",
	"canceled",
]);

export const TERMINAL_WORKFLOW_STATES_LIST = [
	"feedback_received",
	"closed_feedback_incomplete",
	"queue_exhausted_admin_review",
	"closed_no_response",
] as const satisfies readonly WorkflowState[];

const TERMINAL_WORKFLOW_STATES: ReadonlySet<WorkflowState> = new Set(
	TERMINAL_WORKFLOW_STATES_LIST,
);

type AttemptEvent =
	| "send_whatsapp"
	| "send_email_fallback"
	| "accept"
	| "decline_no"
	| "decline_not_this_type"
	| "timeout"
	| "cancel";

type WorkflowEvent =
	| "first_request_sent"
	| "consent_received"
	| "intro_sent"
	| "awaiting_confirmation"
	| "awaiting_feedback"
	| "feedback_complete"
	| "feedback_incomplete_closed"
	| "queue_exhausted"
	| "no_response_closed";

const ATTEMPT_TRANSITIONS: Record<
	AttemptEvent,
	{ from: ReadonlySet<AttemptState>; to: AttemptState }
> = {
	send_whatsapp: {
		from: new Set(["queued"]),
		to: "requested_whatsapp",
	},
	send_email_fallback: {
		from: new Set(["requested_whatsapp"]),
		to: "requested_email_fallback",
	},
	accept: {
		from: new Set(["requested_whatsapp", "requested_email_fallback"]),
		to: "consented",
	},
	decline_no: {
		from: new Set(["requested_whatsapp", "requested_email_fallback"]),
		to: "declined_no",
	},
	decline_not_this_type: {
		from: new Set(["requested_whatsapp", "requested_email_fallback"]),
		to: "declined_not_this_type",
	},
	timeout: {
		from: new Set(["requested_whatsapp", "requested_email_fallback"]),
		to: "timed_out",
	},
	cancel: {
		from: new Set(["queued", "requested_whatsapp", "requested_email_fallback"]),
		to: "canceled",
	},
};

const WORKFLOW_TRANSITIONS: Record<
	WorkflowEvent,
	{ from: ReadonlySet<WorkflowState>; to: WorkflowState }
> = {
	first_request_sent: {
		from: new Set(["queue_pending"]),
		to: "awaiting_candidate_response",
	},
	consent_received: {
		from: new Set(["awaiting_candidate_response"]),
		to: "consent_obtained",
	},
	intro_sent: {
		from: new Set(["consent_obtained"]),
		to: "intro_sent",
	},
	awaiting_confirmation: {
		from: new Set(["intro_sent"]),
		to: "awaiting_connection_confirmation",
	},
	awaiting_feedback: {
		from: new Set(["awaiting_connection_confirmation"]),
		to: "awaiting_feedback",
	},
	feedback_complete: {
		from: new Set(["awaiting_feedback"]),
		to: "feedback_received",
	},
	feedback_incomplete_closed: {
		from: new Set(["awaiting_feedback"]),
		to: "closed_feedback_incomplete",
	},
	queue_exhausted: {
		from: new Set(["awaiting_candidate_response"]),
		to: "queue_exhausted_admin_review",
	},
	no_response_closed: {
		from: new Set(["awaiting_connection_confirmation"]),
		to: "closed_no_response",
	},
};

export class InvalidStateTransitionError extends Error {
	readonly code = "introductions.invalid_state_transition";
	readonly category = "bad_request" as const;
	readonly status = 400;
	readonly entityType: "attempt" | "workflow";
	readonly fromState: string;
	readonly event: string;

	constructor(
		entityType: "attempt" | "workflow",
		fromState: string,
		event: string,
	) {
		super(
			`Invalid ${entityType} state transition: cannot apply '${event}' from state '${fromState}'`,
		);
		this.name = "InvalidStateTransitionError";
		this.entityType = entityType;
		this.fromState = fromState;
		this.event = event;
	}
}

export function transitionAttemptState(
	current: AttemptState,
	event: AttemptEvent,
): AttemptState {
	const transition = ATTEMPT_TRANSITIONS[event];
	if (!transition.from.has(current)) {
		throw new InvalidStateTransitionError("attempt", current, event);
	}
	return transition.to;
}

export function transitionWorkflowState(
	current: WorkflowState,
	event: WorkflowEvent,
): WorkflowState {
	const transition = WORKFLOW_TRANSITIONS[event];
	if (!transition.from.has(current)) {
		throw new InvalidStateTransitionError("workflow", current, event);
	}
	return transition.to;
}

export function isTerminalAttemptState(state: AttemptState): boolean {
	return TERMINAL_ATTEMPT_STATES.has(state);
}

export function isTerminalWorkflowState(state: WorkflowState): boolean {
	return TERMINAL_WORKFLOW_STATES.has(state);
}

export function computeNextFollowUpAt(
	attemptCount: number,
	now: Date,
): Date | undefined {
	if (attemptCount >= MAX_FOLLOW_UP_ATTEMPTS) {
		return undefined;
	}
	const defaultIntervalHours = FOLLOW_UP_INTERVALS_HOURS[0];
	const intervalHours =
		FOLLOW_UP_INTERVALS_HOURS[attemptCount] ??
		FOLLOW_UP_INTERVALS_HOURS.at(-1) ??
		defaultIntervalHours;
	const scheduledAt = new Date(now.getTime() + intervalHours * 60 * 60 * 1000);
	return alignToSendWindow(scheduledAt);
}

function computeIntervalFollowUp(
	attemptCount: number,
	now: Date,
	intervals: readonly number[],
): Date | undefined {
	// Use last interval as fallback to keep workflows scheduled through MAX_FOLLOW_UP_ATTEMPTS
	const lastInterval = intervals.at(-1);
	if (lastInterval === undefined) {
		return undefined;
	}
	const intervalHours = intervals[attemptCount] ?? lastInterval;
	const scheduledAt = new Date(now.getTime() + intervalHours * 60 * 60 * 1000);
	return alignToSendWindow(scheduledAt);
}

function alignToSendWindow(scheduledAt: Date): Date {
	if (isWithinSendWindow(scheduledAt)) {
		return scheduledAt;
	}

	return nextSendWindowStart(scheduledAt);
}

export function computeNextConnectionFollowUpAt(
	attemptCount: number,
	now: Date,
): Date | undefined {
	return computeIntervalFollowUp(
		attemptCount,
		now,
		CONNECTION_CHECK_FOLLOW_UP_INTERVALS_HOURS,
	);
}

export function computeNextFeedbackFollowUpAt(
	attemptCount: number,
	now: Date,
): Date | undefined {
	return computeIntervalFollowUp(
		attemptCount,
		now,
		FEEDBACK_FOLLOW_UP_INTERVALS_HOURS,
	);
}

export function areBothFeedbacksComplete(
	requesterStatus: ParticipantFeedbackStatus,
	targetStatus: ParticipantFeedbackStatus,
): boolean {
	return requesterStatus === "submitted" && targetStatus === "submitted";
}

export function resolveWorkflowFeedbackState(
	requesterStatus: ParticipantFeedbackStatus,
	targetStatus: ParticipantFeedbackStatus,
): "feedback_received" | "closed_feedback_incomplete" | "awaiting_feedback" {
	if (areBothFeedbacksComplete(requesterStatus, targetStatus)) {
		return "feedback_received";
	}
	if (requesterStatus === "timed_out" || targetStatus === "timed_out") {
		return "closed_feedback_incomplete";
	}
	return "awaiting_feedback";
}

export function isWithinSendWindow(now: Date): boolean {
	return isWithinDeliveryWindow({
		at: now,
		preference: DEFAULT_DELIVERY_TIMING_PREFERENCE,
	});
}

export function nextSendWindowStart(now: Date): Date {
	return nextDeliveryWindowStart({
		notBefore: now,
		preference: DEFAULT_DELIVERY_TIMING_PREFERENCE,
	});
}
