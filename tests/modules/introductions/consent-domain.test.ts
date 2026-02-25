import { describe, expect, it } from "vitest";
import {
	BUTTON_IDS,
	parseConnectionCheckPayload,
	parseConsentButtonPayload,
	parseStructuredButtonPayload,
} from "@/modules/introductions/domain/button-payload";
import {
	ConsentAttemptNotFoundError,
	ConsentRateLimitExceededError,
	ConsentWorkflowNotFoundError,
	NoActiveCandidateError,
	OutsideSendWindowError,
	WorkflowAlreadyExistsError,
} from "@/modules/introductions/domain/consent-errors";
import {
	asConsentAttemptId,
	asConsentWorkflowId,
	asFollowUpTaskId,
} from "@/modules/introductions/domain/consent-ids";
import {
	CONNECTION_CHECK_FOLLOW_UP_INTERVALS_HOURS,
	CONSENT_WHATSAPP_TIMEOUT_HOURS,
	FEEDBACK_DELAY_HOURS,
	FEEDBACK_FOLLOW_UP_INTERVALS_HOURS,
	FOLLOW_UP_INTERVALS_HOURS,
	MAX_CANDIDATES_PER_QUEUE,
	MAX_CONSENT_REQUESTS_PER_RECIPIENT_PER_WEEK,
	MAX_FOLLOW_UP_ATTEMPTS,
	SEND_WINDOW_END_HOUR,
	SEND_WINDOW_START_HOUR,
} from "@/modules/introductions/domain/consent-policy";
import {
	type AttemptState,
	areBothFeedbacksComplete,
	computeNextConnectionFollowUpAt,
	computeNextFeedbackFollowUpAt,
	computeNextFollowUpAt,
	InvalidStateTransitionError,
	isTerminalAttemptState,
	isTerminalWorkflowState,
	isWithinSendWindow,
	nextSendWindowStart,
	resolveWorkflowFeedbackState,
	transitionAttemptState,
	transitionWorkflowState,
	type WorkflowState,
} from "@/modules/introductions/domain/consent-states";

describe("consent branded ids", () => {
	describe("asConsentWorkflowId", () => {
		it("returns branded id for valid string", () => {
			expect(asConsentWorkflowId("wf-1")).toBe("wf-1");
		});
		it("throws for empty string", () => {
			expect(() => asConsentWorkflowId("")).toThrow();
		});
		it("throws for whitespace-only string", () => {
			expect(() => asConsentWorkflowId("   ")).toThrow();
		});
	});

	describe("asConsentAttemptId", () => {
		it("returns branded id for valid string", () => {
			expect(asConsentAttemptId("att-1")).toBe("att-1");
		});
		it("throws for empty string", () => {
			expect(() => asConsentAttemptId("")).toThrow();
		});
	});

	describe("asFollowUpTaskId", () => {
		it("returns branded id for valid string", () => {
			expect(asFollowUpTaskId("fut-1")).toBe("fut-1");
		});
		it("throws for empty string", () => {
			expect(() => asFollowUpTaskId("")).toThrow();
		});
	});
});

describe("consent policy constants", () => {
	it("has expected values", () => {
		expect(MAX_CANDIDATES_PER_QUEUE).toBe(3);
		expect(MAX_CONSENT_REQUESTS_PER_RECIPIENT_PER_WEEK).toBe(2);
		expect(CONSENT_WHATSAPP_TIMEOUT_HOURS).toBe(24);
		expect(MAX_FOLLOW_UP_ATTEMPTS).toBe(3);
		expect(FOLLOW_UP_INTERVALS_HOURS).toEqual([24, 72, 168]);
		expect(FEEDBACK_DELAY_HOURS).toBe(72);
		expect(SEND_WINDOW_START_HOUR).toBe(9);
		expect(SEND_WINDOW_END_HOUR).toBe(21);
	});
});

describe("attempt state transitions", () => {
	it("queued -> requested_whatsapp via send_whatsapp", () => {
		expect(transitionAttemptState("queued", "send_whatsapp")).toBe(
			"requested_whatsapp",
		);
	});

	it("requested_whatsapp -> requested_email_fallback via send_email_fallback", () => {
		expect(
			transitionAttemptState("requested_whatsapp", "send_email_fallback"),
		).toBe("requested_email_fallback");
	});

	it("requested_whatsapp -> consented via accept", () => {
		expect(transitionAttemptState("requested_whatsapp", "accept")).toBe(
			"consented",
		);
	});

	it("requested_email_fallback -> consented via accept", () => {
		expect(transitionAttemptState("requested_email_fallback", "accept")).toBe(
			"consented",
		);
	});

	it("requested_whatsapp -> declined_no via decline_no", () => {
		expect(transitionAttemptState("requested_whatsapp", "decline_no")).toBe(
			"declined_no",
		);
	});

	it("requested_whatsapp -> declined_not_this_type via decline_not_this_type", () => {
		expect(
			transitionAttemptState("requested_whatsapp", "decline_not_this_type"),
		).toBe("declined_not_this_type");
	});

	it("requested_whatsapp -> timed_out via timeout", () => {
		expect(transitionAttemptState("requested_whatsapp", "timeout")).toBe(
			"timed_out",
		);
	});

	it("queued -> canceled via cancel", () => {
		expect(transitionAttemptState("queued", "cancel")).toBe("canceled");
	});

	it("requested_whatsapp -> canceled via cancel", () => {
		expect(transitionAttemptState("requested_whatsapp", "cancel")).toBe(
			"canceled",
		);
	});

	it("throws InvalidStateTransitionError for invalid transition", () => {
		expect(() => transitionAttemptState("consented", "accept")).toThrow(
			InvalidStateTransitionError,
		);
	});

	it("throws for terminal state transitions", () => {
		expect(() => transitionAttemptState("timed_out", "send_whatsapp")).toThrow(
			InvalidStateTransitionError,
		);
	});

	it("InvalidStateTransitionError has correct properties", () => {
		try {
			transitionAttemptState("consented", "accept");
		} catch (error) {
			expect(error).toBeInstanceOf(InvalidStateTransitionError);
			const e = error as InvalidStateTransitionError;
			expect(e.entityType).toBe("attempt");
			expect(e.fromState).toBe("consented");
			expect(e.event).toBe("accept");
			expect(e.code).toBe("introductions.invalid_state_transition");
		}
	});
});

describe("workflow state transitions", () => {
	it("queue_pending -> awaiting_candidate_response via first_request_sent", () => {
		expect(transitionWorkflowState("queue_pending", "first_request_sent")).toBe(
			"awaiting_candidate_response",
		);
	});

	it("awaiting_candidate_response -> consent_obtained via consent_received", () => {
		expect(
			transitionWorkflowState(
				"awaiting_candidate_response",
				"consent_received",
			),
		).toBe("consent_obtained");
	});

	it("consent_obtained -> intro_sent via intro_sent", () => {
		expect(transitionWorkflowState("consent_obtained", "intro_sent")).toBe(
			"intro_sent",
		);
	});

	it("intro_sent -> awaiting_connection_confirmation via awaiting_confirmation", () => {
		expect(transitionWorkflowState("intro_sent", "awaiting_confirmation")).toBe(
			"awaiting_connection_confirmation",
		);
	});

	it("awaiting_connection_confirmation -> awaiting_feedback via awaiting_feedback", () => {
		expect(
			transitionWorkflowState(
				"awaiting_connection_confirmation",
				"awaiting_feedback",
			),
		).toBe("awaiting_feedback");
	});

	it("awaiting_feedback -> feedback_received via feedback_complete", () => {
		expect(
			transitionWorkflowState("awaiting_feedback", "feedback_complete"),
		).toBe("feedback_received");
	});

	it("awaiting_feedback -> closed_feedback_incomplete via feedback_incomplete_closed", () => {
		expect(
			transitionWorkflowState(
				"awaiting_feedback",
				"feedback_incomplete_closed",
			),
		).toBe("closed_feedback_incomplete");
	});

	it("awaiting_candidate_response -> queue_exhausted_admin_review via queue_exhausted", () => {
		expect(
			transitionWorkflowState("awaiting_candidate_response", "queue_exhausted"),
		).toBe("queue_exhausted_admin_review");
	});

	it("awaiting_connection_confirmation -> closed_no_response via no_response_closed", () => {
		expect(
			transitionWorkflowState(
				"awaiting_connection_confirmation",
				"no_response_closed",
			),
		).toBe("closed_no_response");
	});

	it("throws for invalid workflow transition", () => {
		expect(() =>
			transitionWorkflowState("feedback_received", "feedback_complete"),
		).toThrow(InvalidStateTransitionError);
	});
});

describe("terminal state checks", () => {
	const terminalAttemptStates: AttemptState[] = [
		"consented",
		"declined_no",
		"declined_not_this_type",
		"timed_out",
		"canceled",
	];
	const nonTerminalAttemptStates: AttemptState[] = [
		"queued",
		"requested_whatsapp",
		"requested_email_fallback",
	];

	for (const state of terminalAttemptStates) {
		it(`${state} is terminal attempt state`, () => {
			expect(isTerminalAttemptState(state)).toBe(true);
		});
	}

	for (const state of nonTerminalAttemptStates) {
		it(`${state} is not terminal attempt state`, () => {
			expect(isTerminalAttemptState(state)).toBe(false);
		});
	}

	const terminalWorkflowStates: WorkflowState[] = [
		"feedback_received",
		"closed_feedback_incomplete",
		"queue_exhausted_admin_review",
		"closed_no_response",
	];
	const nonTerminalWorkflowStates: WorkflowState[] = [
		"queue_pending",
		"awaiting_candidate_response",
		"consent_obtained",
		"intro_sent",
		"awaiting_connection_confirmation",
		"awaiting_feedback",
	];

	for (const state of terminalWorkflowStates) {
		it(`${state} is terminal workflow state`, () => {
			expect(isTerminalWorkflowState(state)).toBe(true);
		});
	}

	for (const state of nonTerminalWorkflowStates) {
		it(`${state} is not terminal workflow state`, () => {
			expect(isTerminalWorkflowState(state)).toBe(false);
		});
	}
});

describe("computeNextFollowUpAt", () => {
	const now = new Date("2026-02-22T18:00:00Z");

	it("returns 24h after first attempt when within send window", () => {
		const result = computeNextFollowUpAt(0, now);
		expect(result).toBeDefined();
		expect(result?.getTime() - now.getTime()).toBe(24 * 60 * 60 * 1000);
	});

	it("returns 72h after second attempt when within send window", () => {
		const result = computeNextFollowUpAt(1, now);
		expect(result).toBeDefined();
		expect(result?.getTime() - now.getTime()).toBe(72 * 60 * 60 * 1000);
	});

	it("returns 168h after third attempt when within send window", () => {
		const result = computeNextFollowUpAt(2, now);
		expect(result).toBeDefined();
		expect(result?.getTime() - now.getTime()).toBe(168 * 60 * 60 * 1000);
	});

	it("returns undefined when max attempts reached", () => {
		const result = computeNextFollowUpAt(3, now);
		expect(result).toBeUndefined();
	});

	it("returns undefined when beyond max attempts", () => {
		const result = computeNextFollowUpAt(5, now);
		expect(result).toBeUndefined();
	});
});

describe("stage-specific follow-up intervals", () => {
	const now = new Date("2026-02-22T18:00:00Z");

	it("uses configured connection intervals by index", () => {
		CONNECTION_CHECK_FOLLOW_UP_INTERVALS_HOURS.forEach(
			(intervalHours, attemptCount) => {
				const result = computeNextConnectionFollowUpAt(attemptCount, now);
				expect(result).toBeDefined();
				if (!result) {
					return;
				}
				expect((result.getTime() - now.getTime()) / (60 * 60 * 1000)).toBe(
					intervalHours,
				);
			},
		);
	});

	it("reuses the last connection interval for later attempts", () => {
		const lastInterval = CONNECTION_CHECK_FOLLOW_UP_INTERVALS_HOURS.at(-1);
		expect(lastInterval).toBeDefined();
		if (lastInterval === undefined) {
			return;
		}
		for (
			let attemptCount = CONNECTION_CHECK_FOLLOW_UP_INTERVALS_HOURS.length;
			attemptCount <= MAX_FOLLOW_UP_ATTEMPTS + 2;
			attemptCount += 1
		) {
			const result = computeNextConnectionFollowUpAt(attemptCount, now);
			expect(result).toBeDefined();
			if (!result) {
				return;
			}
			expect((result.getTime() - now.getTime()) / (60 * 60 * 1000)).toBe(
				lastInterval,
			);
		}
	});

	it("uses configured feedback intervals by index", () => {
		FEEDBACK_FOLLOW_UP_INTERVALS_HOURS.forEach(
			(intervalHours, attemptCount) => {
				const result = computeNextFeedbackFollowUpAt(attemptCount, now);
				expect(result).toBeDefined();
				if (!result) {
					return;
				}
				expect((result.getTime() - now.getTime()) / (60 * 60 * 1000)).toBe(
					intervalHours,
				);
			},
		);
	});

	it("reuses the last feedback interval for later attempts", () => {
		const lastInterval = FEEDBACK_FOLLOW_UP_INTERVALS_HOURS.at(-1);
		expect(lastInterval).toBeDefined();
		if (lastInterval === undefined) {
			return;
		}
		for (
			let attemptCount = FEEDBACK_FOLLOW_UP_INTERVALS_HOURS.length;
			attemptCount <= MAX_FOLLOW_UP_ATTEMPTS + 2;
			attemptCount += 1
		) {
			const result = computeNextFeedbackFollowUpAt(attemptCount, now);
			expect(result).toBeDefined();
			if (!result) {
				return;
			}
			expect((result.getTime() - now.getTime()) / (60 * 60 * 1000)).toBe(
				lastInterval,
			);
		}
	});
});

describe("feedback functions", () => {
	describe("areBothFeedbacksComplete", () => {
		it("returns true when both submitted", () => {
			expect(areBothFeedbacksComplete("submitted", "submitted")).toBe(true);
		});

		it("returns false when requester pending", () => {
			expect(areBothFeedbacksComplete("pending", "submitted")).toBe(false);
		});

		it("returns false when target pending", () => {
			expect(areBothFeedbacksComplete("submitted", "pending")).toBe(false);
		});

		it("returns false when both pending", () => {
			expect(areBothFeedbacksComplete("pending", "pending")).toBe(false);
		});

		it("returns false when one timed_out", () => {
			expect(areBothFeedbacksComplete("submitted", "timed_out")).toBe(false);
		});
	});

	describe("resolveWorkflowFeedbackState", () => {
		it("returns feedback_received when both submitted", () => {
			expect(resolveWorkflowFeedbackState("submitted", "submitted")).toBe(
				"feedback_received",
			);
		});

		it("returns closed_feedback_incomplete when requester timed_out", () => {
			expect(resolveWorkflowFeedbackState("timed_out", "submitted")).toBe(
				"closed_feedback_incomplete",
			);
		});

		it("returns closed_feedback_incomplete when target timed_out", () => {
			expect(resolveWorkflowFeedbackState("submitted", "timed_out")).toBe(
				"closed_feedback_incomplete",
			);
		});

		it("returns closed_feedback_incomplete when both timed_out", () => {
			expect(resolveWorkflowFeedbackState("timed_out", "timed_out")).toBe(
				"closed_feedback_incomplete",
			);
		});

		it("returns awaiting_feedback when both pending", () => {
			expect(resolveWorkflowFeedbackState("pending", "pending")).toBe(
				"awaiting_feedback",
			);
		});

		it("returns awaiting_feedback when one submitted other pending", () => {
			expect(resolveWorkflowFeedbackState("submitted", "pending")).toBe(
				"awaiting_feedback",
			);
		});
	});
});

describe("send window", () => {
	it("returns true at 12pm PST (noon)", () => {
		// 12pm PST = 8pm UTC
		const noon = new Date("2026-02-22T20:00:00Z");
		expect(isWithinSendWindow(noon)).toBe(true);
	});

	it("returns true at 9am PST", () => {
		// 9am PST = 5pm UTC
		const nineAm = new Date("2026-02-22T17:00:00Z");
		expect(isWithinSendWindow(nineAm)).toBe(true);
	});

	it("returns false at 9pm PST", () => {
		// 9pm PST = 5am UTC next day
		const ninePm = new Date("2026-02-23T05:00:00Z");
		expect(isWithinSendWindow(ninePm)).toBe(false);
	});

	it("returns false at 3am PST", () => {
		// 3am PST = 11am UTC
		const threeAm = new Date("2026-02-22T11:00:00Z");
		expect(isWithinSendWindow(threeAm)).toBe(false);
	});

	it("returns false at 8am PST", () => {
		// 8am PST = 4pm UTC
		const eightAm = new Date("2026-02-22T16:00:00Z");
		expect(isWithinSendWindow(eightAm)).toBe(false);
	});
});

describe("nextSendWindowStart", () => {
	it("returns next 9am PST when currently after window", () => {
		// 10pm PST = 6am UTC next day
		const tenPm = new Date("2026-02-23T06:00:00Z");
		const result = nextSendWindowStart(tenPm);
		expect(result.getTime()).toBeGreaterThan(tenPm.getTime());
	});

	it("returns same-day 9am PST when currently before window", () => {
		// 3am PST = 11am UTC
		const threeAm = new Date("2026-02-22T11:00:00Z");
		const result = nextSendWindowStart(threeAm);
		expect(result.getTime()).toBeGreaterThan(threeAm.getTime());
		expect(result.getTime()).toBeLessThan(
			threeAm.getTime() + 12 * 60 * 60 * 1000,
		);
	});

	it("keeps 9am local time across spring DST transition", () => {
		const lateNightBeforeWindow = new Date("2026-03-08T06:00:00Z");
		const result = nextSendWindowStart(lateNightBeforeWindow);
		expect(result.toISOString()).toBe("2026-03-08T16:00:00.000Z");
	});
});

describe("consent errors", () => {
	it("ConsentWorkflowNotFoundError", () => {
		const error = new ConsentWorkflowNotFoundError();
		expect(error.name).toBe("ConsentWorkflowNotFoundError");
		expect(error.code).toBe("introductions.consent_workflow_not_found");
		expect(error.category).toBe("not_found");
	});

	it("ConsentAttemptNotFoundError", () => {
		const error = new ConsentAttemptNotFoundError();
		expect(error.name).toBe("ConsentAttemptNotFoundError");
		expect(error.code).toBe("introductions.consent_attempt_not_found");
		expect(error.category).toBe("not_found");
	});

	it("ConsentRateLimitExceededError", () => {
		const error = new ConsentRateLimitExceededError("user-123");
		expect(error.name).toBe("ConsentRateLimitExceededError");
		expect(error.code).toBe("introductions.consent_rate_limit_exceeded");
		expect(error.category).toBe("rate_limit");
		expect(error.details).toEqual({ candidateUserId: "user-123" });
	});

	it("NoActiveCandidateError", () => {
		const error = new NoActiveCandidateError();
		expect(error.name).toBe("NoActiveCandidateError");
		expect(error.code).toBe("introductions.no_active_candidate");
		expect(error.category).toBe("bad_request");
	});

	it("WorkflowAlreadyExistsError", () => {
		const error = new WorkflowAlreadyExistsError("req-1");
		expect(error.name).toBe("WorkflowAlreadyExistsError");
		expect(error.code).toBe("introductions.workflow_already_exists");
		expect(error.category).toBe("conflict");
		expect(error.details).toEqual({ requestId: "req-1" });
	});

	it("OutsideSendWindowError", () => {
		const error = new OutsideSendWindowError();
		expect(error.name).toBe("OutsideSendWindowError");
		expect(error.code).toBe("introductions.outside_send_window");
		expect(error.category).toBe("bad_request");
	});
});

describe("button payload parsing", () => {
	describe("parseConsentButtonPayload", () => {
		it("returns accept for 'Yes, I'm interested'", () => {
			expect(parseConsentButtonPayload("Yes, I'm interested")).toBe("accept");
		});

		it("returns accept for 'yes_interested'", () => {
			expect(parseConsentButtonPayload("yes_interested")).toBe("accept");
		});

		it("returns accept for 'yes'", () => {
			expect(parseConsentButtonPayload("yes")).toBe("accept");
		});

		it("returns accept for 'accept'", () => {
			expect(parseConsentButtonPayload("accept")).toBe("accept");
		});

		it("returns decline for 'Not right now'", () => {
			expect(parseConsentButtonPayload("Not right now")).toBe("decline");
		});

		it("returns decline for 'not_right_now'", () => {
			expect(parseConsentButtonPayload("not_right_now")).toBe("decline");
		});

		it("returns decline for 'no'", () => {
			expect(parseConsentButtonPayload("no")).toBe("decline");
		});

		it("returns decline for 'decline'", () => {
			expect(parseConsentButtonPayload("decline")).toBe("decline");
		});

		it("returns undefined for unknown payload", () => {
			expect(parseConsentButtonPayload("maybe later")).toBeUndefined();
		});

		it("trims whitespace", () => {
			expect(parseConsentButtonPayload("  yes  ")).toBe("accept");
		});
	});

	describe("parseConnectionCheckPayload", () => {
		it("returns confirmed for 'Yes, we connected'", () => {
			expect(parseConnectionCheckPayload("Yes, we connected")).toBe(
				"confirmed",
			);
		});

		it("returns confirmed for 'yes_connected'", () => {
			expect(parseConnectionCheckPayload("yes_connected")).toBe("confirmed");
		});

		it("returns confirmed for 'yes'", () => {
			expect(parseConnectionCheckPayload("yes")).toBe("confirmed");
		});

		it("returns confirmed for 'confirmed'", () => {
			expect(parseConnectionCheckPayload("confirmed")).toBe("confirmed");
		});

		it("returns not_yet for 'Not yet'", () => {
			expect(parseConnectionCheckPayload("Not yet")).toBe("not_yet");
		});

		it("returns not_yet for 'not_yet'", () => {
			expect(parseConnectionCheckPayload("not_yet")).toBe("not_yet");
		});

		it("returns not_yet for 'no'", () => {
			expect(parseConnectionCheckPayload("no")).toBe("not_yet");
		});

		it("returns undefined for unknown payload", () => {
			expect(parseConnectionCheckPayload("dunno")).toBeUndefined();
		});
	});
});

describe("parseStructuredButtonPayload", () => {
	it("resolves consent accept", () => {
		expect(parseStructuredButtonPayload(BUTTON_IDS.consentAccept)).toEqual({
			introStage: "consent",
			response: "accept",
		});
	});

	it("resolves consent decline_no", () => {
		expect(parseStructuredButtonPayload(BUTTON_IDS.consentDeclineNo)).toEqual({
			introStage: "consent",
			response: "decline",
		});
	});

	it("resolves consent decline_type", () => {
		expect(parseStructuredButtonPayload(BUTTON_IDS.consentDeclineType)).toEqual(
			{
				introStage: "consent",
				response: "decline",
			},
		);
	});

	it("resolves connection confirmed", () => {
		expect(
			parseStructuredButtonPayload(BUTTON_IDS.connectionConfirmed),
		).toEqual({
			introStage: "connection",
			response: "confirmed",
		});
	});

	it("resolves connection not_yet", () => {
		expect(parseStructuredButtonPayload(BUTTON_IDS.connectionNotYet)).toEqual({
			introStage: "connection",
			response: "not_yet",
		});
	});

	it("resolves feedback submit", () => {
		expect(parseStructuredButtonPayload(BUTTON_IDS.feedbackSubmit)).toEqual({
			introStage: "feedback",
			response: "submit_feedback",
		});
	});

	it("returns undefined for unknown string", () => {
		expect(parseStructuredButtonPayload("hello")).toBeUndefined();
	});

	it("returns undefined for empty string", () => {
		expect(parseStructuredButtonPayload("")).toBeUndefined();
	});

	it("trims whitespace", () => {
		expect(
			parseStructuredButtonPayload(`  ${BUTTON_IDS.consentAccept}  `),
		).toEqual({
			introStage: "consent",
			response: "accept",
		});
	});

	it("returns undefined for partial match", () => {
		expect(parseStructuredButtonPayload("intro:consent")).toBeUndefined();
	});
});
