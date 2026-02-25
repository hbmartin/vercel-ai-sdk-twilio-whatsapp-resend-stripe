import type { UserId } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import {
	type IntroStage,
	parseConnectionCheckPayload,
	parseConsentButtonPayload,
	parseFeedbackButtonPayload,
	parseStructuredButtonPayload,
} from "../../domain";
import type { ConfirmConnectionResult } from "./confirm-connection";
import type { RecordConsentResponseResult } from "./record-consent-response";
import type { RecordFeedbackResult } from "./record-feedback";

export interface ConsentButtonInterceptorDependencies {
	recordConsentResponse: (params: {
		candidateUserId: UserId;
		response: "accept" | "decline";
		responseChannel: string;
		responseText: string;
	}) => Promise<RecordConsentResponseResult>;
	confirmConnection: (params: {
		userId: UserId;
		confirmed: boolean;
	}) => Promise<ConfirmConnectionResult>;
	recordFeedback: (params: {
		userId: UserId;
		rating: number;
		feedback?: string | undefined;
	}) => Promise<RecordFeedbackResult>;
	getPendingInteractionStage: (params: {
		userId: UserId;
	}) => Promise<PendingInteractionStage>;
	logger: Logger;
}

export type PendingInteractionStage =
	| "awaiting_candidate_response"
	| "awaiting_connection_confirmation"
	| "awaiting_feedback"
	| "none";

const CONSENT_RESPONSE_MESSAGES: Record<
	RecordConsentResponseResult["outcome"],
	string
> = {
	accepted:
		"Thanks for your interest! We'll be making an introduction shortly.",
	declined:
		"No problem — we respect your decision. Thanks for letting us know.",
	already_resolved: "We've already recorded your response. Thanks!",
	not_found: "",
};

const CONNECTION_RESPONSE_MESSAGES: Record<
	ConfirmConnectionResult["outcome"],
	string
> = {
	confirmed: "Great to hear you've connected! We'll follow up soon.",
	not_yet_recorded: "Got it — no rush! We'll check back in with you later.",
	not_found: "",
};

const FEEDBACK_RESPONSE_MESSAGES: Record<
	RecordFeedbackResult["outcome"],
	string
> = {
	recorded:
		"Thanks for sharing your feedback! Your input helps us make better introductions.",
	not_found: "",
};

const STALE_BUTTON_RESPONSE =
	"That button is no longer active for this introduction. Please use the latest message in this thread.";

const INTRO_STAGE_TO_PENDING: Record<
	IntroStage,
	Exclude<PendingInteractionStage, "none">
> = {
	consent: "awaiting_candidate_response",
	connection: "awaiting_connection_confirmation",
	feedback: "awaiting_feedback",
};

const STALE_CONSENT_PAYLOADS: ReadonlySet<string> = new Set([
	"Yes, I'm interested",
	"yes_interested",
	"Not right now",
	"not_right_now",
]);

const STALE_CONNECTION_PAYLOADS: ReadonlySet<string> = new Set([
	"Yes, we connected",
	"yes_connected",
	"Not yet",
	"not_yet",
]);

const STALE_FEEDBACK_PAYLOADS: ReadonlySet<string> = new Set([
	"Leave feedback",
	"leave_feedback",
	"feedback",
	"submit_feedback",
]);

export type ConsentButtonInterceptResult =
	| { intercepted: true; responseText: string }
	| { intercepted: false };

export interface ConsentButtonInterceptor {
	tryIntercept: (params: {
		userId: UserId;
		messageBody: string;
	}) => Promise<ConsentButtonInterceptResult>;
}

export function createConsentButtonInterceptor(
	deps: ConsentButtonInterceptorDependencies,
): ConsentButtonInterceptor {
	return {
		async tryIntercept(params: { userId: UserId; messageBody: string }) {
			const stage = await deps.getPendingInteractionStage({
				userId: params.userId,
			});

			const stageRoutedResult =
				stage === "none"
					? ({
							intercepted: false as const,
						} satisfies ConsentButtonInterceptResult)
					: await routeByStage({ deps, stage, ...params });

			if (stageRoutedResult.intercepted) {
				return stageRoutedResult;
			}

			const parsedPayload = parseKnownButtonPayload({
				messageBody: params.messageBody,
				currentStage: stage,
			});
			if (!parsedPayload) {
				return stageRoutedResult;
			}

			deps.logger.info({
				event: "consent_button_interceptor.stale_button_intercepted",
				details: {
					userId: params.userId,
					currentStage: stage,
					payloadStage: parsedPayload.stage,
				},
			});

			return { intercepted: true, responseText: STALE_BUTTON_RESPONSE };
		},
	};
}

function routeByStage(params: {
	deps: ConsentButtonInterceptorDependencies;
	stage: Exclude<PendingInteractionStage, "none">;
	userId: UserId;
	messageBody: string;
}): Promise<ConsentButtonInterceptResult> {
	const { deps, stage, userId, messageBody } = params;

	const structured = parseStructuredButtonPayload(messageBody);
	if (structured && INTRO_STAGE_TO_PENDING[structured.introStage] === stage) {
		return routeStructuredPayload({ deps, userId, messageBody, structured });
	}

	switch (stage) {
		case "awaiting_candidate_response": {
			const consentResponse = parseConsentButtonPayload(messageBody);
			if (consentResponse) {
				return interceptConsentResponse({
					deps,
					userId,
					response: consentResponse,
					messageBody,
				});
			}
			return Promise.resolve({ intercepted: false as const });
		}
		case "awaiting_connection_confirmation": {
			const connectionResponse = parseConnectionCheckPayload(messageBody);
			if (connectionResponse) {
				return interceptConnectionCheck({
					deps,
					userId,
					confirmed: connectionResponse === "confirmed",
					messageBody,
				});
			}
			return Promise.resolve({ intercepted: false as const });
		}
		case "awaiting_feedback": {
			const feedbackResponse = parseFeedbackButtonPayload(messageBody);
			if (feedbackResponse) {
				return interceptFeedbackSubmission({
					deps,
					userId,
				});
			}
			return Promise.resolve({ intercepted: false as const });
		}
	}
}

function routeStructuredPayload(params: {
	deps: ConsentButtonInterceptorDependencies;
	userId: UserId;
	messageBody: string;
	structured: Exclude<
		ReturnType<typeof parseStructuredButtonPayload>,
		undefined
	>;
}): Promise<ConsentButtonInterceptResult> {
	const { deps, userId, messageBody, structured } = params;

	switch (structured.introStage) {
		case "consent":
			return interceptConsentResponse({
				deps,
				userId,
				response: structured.response,
				messageBody,
			});
		case "connection":
			return interceptConnectionCheck({
				deps,
				userId,
				confirmed: structured.response === "confirmed",
				messageBody,
			});
		case "feedback":
			return interceptFeedbackSubmission({ deps, userId });
	}
}

async function interceptConsentResponse(params: {
	deps: ConsentButtonInterceptorDependencies;
	userId: UserId;
	response: "accept" | "decline";
	messageBody: string;
}): Promise<ConsentButtonInterceptResult> {
	const { deps, userId, response, messageBody } = params;

	const result = await deps.recordConsentResponse({
		candidateUserId: userId,
		response,
		responseChannel: "whatsapp",
		responseText: messageBody,
	});

	deps.logger.info({
		event: "consent_button_interceptor.consent_recorded",
		details: { userId, response, outcome: result.outcome },
	});

	const responseText = CONSENT_RESPONSE_MESSAGES[result.outcome] ?? "";
	if (result.outcome === "not_found") {
		return { intercepted: false };
	}

	return { intercepted: true, responseText };
}

async function interceptConnectionCheck(params: {
	deps: ConsentButtonInterceptorDependencies;
	userId: UserId;
	confirmed: boolean;
	messageBody: string;
}): Promise<ConsentButtonInterceptResult> {
	const { deps, userId, confirmed, messageBody } = params;

	const result = await deps.confirmConnection({
		userId,
		confirmed,
	});

	deps.logger.info({
		event: "consent_button_interceptor.connection_check_recorded",
		details: { userId, confirmed, outcome: result.outcome, body: messageBody },
	});

	const responseText = CONNECTION_RESPONSE_MESSAGES[result.outcome] ?? "";
	if (result.outcome === "not_found") {
		return { intercepted: false };
	}

	return { intercepted: true, responseText };
}

async function interceptFeedbackSubmission(params: {
	deps: ConsentButtonInterceptorDependencies;
	userId: UserId;
}): Promise<ConsentButtonInterceptResult> {
	const { deps, userId } = params;

	// Feedback button tap triggers a default rating; detailed feedback comes via the AI tool
	const result = await deps.recordFeedback({
		userId,
		rating: 5,
	});

	deps.logger.info({
		event: "consent_button_interceptor.feedback_recorded",
		details: { userId, outcome: result.outcome },
	});

	const responseText = FEEDBACK_RESPONSE_MESSAGES[result.outcome] ?? "";
	if (result.outcome === "not_found") {
		return { intercepted: false };
	}

	return { intercepted: true, responseText };
}

function parseKnownButtonPayload(params: {
	messageBody: string;
	currentStage: PendingInteractionStage;
}): { stage: Exclude<PendingInteractionStage, "none"> } | undefined {
	const structured = parseStructuredButtonPayload(params.messageBody);
	if (structured) {
		const payloadStage = INTRO_STAGE_TO_PENDING[structured.introStage];
		if (payloadStage !== params.currentStage) {
			return { stage: payloadStage };
		}
		return undefined;
	}

	const normalizedMessageBody = params.messageBody.trim();

	if (
		params.currentStage !== "awaiting_candidate_response" &&
		STALE_CONSENT_PAYLOADS.has(normalizedMessageBody)
	) {
		return { stage: "awaiting_candidate_response" };
	}
	if (
		params.currentStage !== "awaiting_connection_confirmation" &&
		STALE_CONNECTION_PAYLOADS.has(normalizedMessageBody)
	) {
		return { stage: "awaiting_connection_confirmation" };
	}
	if (
		params.currentStage !== "awaiting_feedback" &&
		STALE_FEEDBACK_PAYLOADS.has(normalizedMessageBody)
	) {
		return { stage: "awaiting_feedback" };
	}

	return undefined;
}
