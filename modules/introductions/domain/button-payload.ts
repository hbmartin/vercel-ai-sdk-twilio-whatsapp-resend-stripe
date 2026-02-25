export type ConsentResponse = "accept" | "decline";
export type ConnectionCheckResponse = "confirmed" | "not_yet";
export type FeedbackButtonResponse = "submit_feedback";

const CONSENT_ACCEPT_PAYLOADS: ReadonlySet<string> = new Set([
	"Yes, I'm interested",
	"yes_interested",
	"yes",
	"accept",
]);

const CONSENT_DECLINE_PAYLOADS: ReadonlySet<string> = new Set([
	"Not right now",
	"not_right_now",
	"no",
	"decline",
]);

const CONNECTION_CONFIRMED_PAYLOADS: ReadonlySet<string> = new Set([
	"Yes, we connected",
	"yes_connected",
	"yes",
	"confirmed",
]);

const CONNECTION_NOT_YET_PAYLOADS: ReadonlySet<string> = new Set([
	"Not yet",
	"not_yet",
	"no",
]);

const FEEDBACK_SUBMIT_PAYLOADS: ReadonlySet<string> = new Set([
	"Leave feedback",
	"leave_feedback",
	"feedback",
	"submit_feedback",
]);

export function parseConsentButtonPayload(
	payload: string,
): ConsentResponse | undefined {
	const normalized = payload.trim();
	if (CONSENT_ACCEPT_PAYLOADS.has(normalized)) {
		return "accept";
	}
	if (CONSENT_DECLINE_PAYLOADS.has(normalized)) {
		return "decline";
	}
	return undefined;
}

export function parseConnectionCheckPayload(
	payload: string,
): ConnectionCheckResponse | undefined {
	const normalized = payload.trim();
	if (CONNECTION_CONFIRMED_PAYLOADS.has(normalized)) {
		return "confirmed";
	}
	if (CONNECTION_NOT_YET_PAYLOADS.has(normalized)) {
		return "not_yet";
	}
	return undefined;
}

export function parseFeedbackButtonPayload(
	payload: string,
): FeedbackButtonResponse | undefined {
	const normalized = payload.trim();
	if (FEEDBACK_SUBMIT_PAYLOADS.has(normalized)) {
		return "submit_feedback";
	}
	return undefined;
}

// ============================================================================
// Structured Button IDs
// ============================================================================

export type IntroStage = "consent" | "connection" | "feedback";

export const BUTTON_IDS = {
	consentAccept: "intro:consent:accept",
	consentDeclineNo: "intro:consent:decline_no",
	consentDeclineType: "intro:consent:decline_type",
	connectionConfirmed: "intro:connection:confirmed",
	connectionNotYet: "intro:connection:not_yet",
	feedbackSubmit: "intro:feedback:submit",
} as const;

export type StructuredButtonPayload =
	| { introStage: "consent"; response: ConsentResponse }
	| { introStage: "connection"; response: ConnectionCheckResponse }
	| { introStage: "feedback"; response: FeedbackButtonResponse };

const STRUCTURED_ID_MAP = new Map<string, StructuredButtonPayload>([
	[BUTTON_IDS.consentAccept, { introStage: "consent", response: "accept" }],
	[BUTTON_IDS.consentDeclineNo, { introStage: "consent", response: "decline" }],
	[
		BUTTON_IDS.consentDeclineType,
		{ introStage: "consent", response: "decline" },
	],
	[
		BUTTON_IDS.connectionConfirmed,
		{ introStage: "connection", response: "confirmed" },
	],
	[
		BUTTON_IDS.connectionNotYet,
		{ introStage: "connection", response: "not_yet" },
	],
	[
		BUTTON_IDS.feedbackSubmit,
		{ introStage: "feedback", response: "submit_feedback" },
	],
]);

export function parseStructuredButtonPayload(
	payload: string,
): StructuredButtonPayload | undefined {
	return STRUCTURED_ID_MAP.get(payload.trim());
}
