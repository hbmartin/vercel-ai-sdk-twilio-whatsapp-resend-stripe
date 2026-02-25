import {
	type CompleteOnboardingResult,
	checkConsentStatusResultSchema,
	completeOnboardingResultSchema,
	confirmConnectionResultSchema,
	FALLBACK_RESPONSE,
	lookupIntroRequestsResultSchema,
	requestIntroResultSchema,
	respondToConsentRequestResultSchema,
	sendPaymentLinkResultSchema,
	submitIntroFeedbackResultSchema,
} from "@/modules/ai";
import { assertNever } from "@/modules/kernel/domain";
import { logWhatsAppEvent } from "@/modules/whatsapp/infrastructure/observability";
import type { ToolOutputByName, ToolResolutionByName } from "./contracts";
import type { ToolResolutionDescriptor } from "./tool-resolution-registry";

export const ONBOARDING_COMPLETE_RESPONSE =
	"Your profile is all set. I'll use what you shared to tailor your invites, introductions, and opportunities.";

export const sendPaymentLinkDescriptor: ToolResolutionDescriptor<"sendPaymentLink"> =
	{
		toolName: "sendPaymentLink",
		schema: sendPaymentLinkResultSchema,
		successOutcome: "success",
		resolve(output) {
			if (output.status === "success") {
				return {
					response: `Here's your complimentary access pass: ${"url" in output ? output.url : ""}`,
					outcome: "success",
				};
			}
			if ("error" in output && output.error !== undefined) {
				logWhatsAppEvent("warn", {
					event: "whatsapp.tool.send_payment_link_failed",
					direction: "internal",
					details: { error: output.error },
				});
			}
			return {
				response:
					"I couldn't send your payment link right now. Please try again or contact support.",
				outcome: "failure",
			};
		},
	};

function resolvePaymentLinkResponse(
	paymentLink: Extract<
		CompleteOnboardingResult,
		{ outcome: "saved" }
	>["paymentLink"],
): string {
	switch (paymentLink.status) {
		case "success":
			return "url" in paymentLink
				? `${ONBOARDING_COMPLETE_RESPONSE}\n\nClick here to access your free access pass and unlock all of my capabilities: ${paymentLink.url}`
				: ONBOARDING_COMPLETE_RESPONSE;
		case "failed":
			return `${ONBOARDING_COMPLETE_RESPONSE}\n\nI couldn't generate your payment link right now — just ask me for it and I'll try again.`;
		case "none":
			return ONBOARDING_COMPLETE_RESPONSE;
	}
}

export const completeOnboardingDescriptor: ToolResolutionDescriptor<"completeOnboarding"> =
	{
		toolName: "completeOnboarding",
		schema: completeOnboardingResultSchema,
		successOutcome: "saved",
		resolve(output) {
			if (output.outcome !== "saved") {
				return {
					response: FALLBACK_RESPONSE,
					outcome: output.outcome,
				};
			}
			return {
				response: resolvePaymentLinkResponse(output.paymentLink),
				outcome: "saved",
			};
		},
	};

type RequestIntroOutput = ToolOutputByName<"requestIntro">;
type RequestIntroStatus = RequestIntroOutput["status"];
type RequestIntroOutputByStatus<TStatus extends RequestIntroStatus> = Extract<
	RequestIntroOutput,
	{ status: TStatus }
>;
type RequestIntroResolution = Pick<
	ToolResolutionByName<"requestIntro">,
	"response" | "outcome"
>;

const requestIntroStatusResolvers = {
	// Tone tuning for deterministic tool responses lives here (outside prompt-only changes).
	submitted: (
		_output: RequestIntroOutputByStatus<"submitted">,
	): RequestIntroResolution => ({
		response:
			"Let me work on that and I'll get back to you when I have some good matches.",
		outcome: "submitted",
	}),
	limit_reached: (
		output: RequestIntroOutputByStatus<"limit_reached">,
	): RequestIntroResolution => ({
		response: `You've reached the maximum number of open introduction requests (${output.limit}). Please wait for existing requests to be fulfilled.`,
		outcome: "limit_reached",
	}),
	error: (
		_output: RequestIntroOutputByStatus<"error">,
	): RequestIntroResolution => ({
		response:
			"I couldn't submit your introduction request right now. Please try again in a moment.",
		outcome: "error",
	}),
} satisfies {
	[TStatus in RequestIntroStatus]: (
		output: RequestIntroOutputByStatus<TStatus>,
	) => RequestIntroResolution;
};

function resolveRequestIntroOutput(
	output: RequestIntroOutput,
): RequestIntroResolution {
	switch (output.status) {
		case "submitted":
			return requestIntroStatusResolvers.submitted(output);
		case "limit_reached":
			return requestIntroStatusResolvers.limit_reached(output);
		case "error":
			return requestIntroStatusResolvers.error(output);
		default:
			return assertNever(output);
	}
}

export const requestIntroDescriptor: ToolResolutionDescriptor<"requestIntro"> =
	{
		toolName: "requestIntro",
		schema: requestIntroResultSchema,
		successOutcome: "submitted",
		resolve: resolveRequestIntroOutput,
	};

type LookupIntroRequestsOutput = ToolOutputByName<"lookupIntroRequests">;
type LookupIntroRequestsResolution = Pick<
	ToolResolutionByName<"lookupIntroRequests">,
	"response" | "outcome"
>;

function resolveLookupIntroRequestsOutput(
	output: LookupIntroRequestsOutput,
): LookupIntroRequestsResolution {
	switch (output.status) {
		case "found":
			return {
				response: `You have ${output.requests.length} introduction request(s) on file.`,
				outcome: "found",
			};
		case "none":
			return {
				response:
					"You don't have any introduction requests right now. Feel free to ask me for an introduction anytime!",
				outcome: "none",
			};
		case "error":
			return {
				response:
					"I couldn't look up your introduction requests right now. Please try again in a moment.",
				outcome: "error",
			};
		default:
			return assertNever(output);
	}
}

export const lookupIntroRequestsDescriptor: ToolResolutionDescriptor<"lookupIntroRequests"> =
	{
		toolName: "lookupIntroRequests",
		schema: lookupIntroRequestsResultSchema,
		successOutcome: "found",
		resolve: resolveLookupIntroRequestsOutput,
	};

type CheckConsentStatusOutput = ToolOutputByName<"checkConsentStatus">;
type CheckConsentStatusResolution = Pick<
	ToolResolutionByName<"checkConsentStatus">,
	"response" | "outcome"
>;

const UNKNOWN_WORKFLOW_STATUS_LABEL = "Status unavailable";

const WORKFLOW_STATUS_LABELS: Record<string, string> = {
	queue_pending: "Queued — waiting for the right time to reach out",
	awaiting_candidate_response: "Waiting for a potential match to respond",
	consent_obtained: "Match agreed — preparing your introduction",
	intro_sent: "Introduction sent",
	awaiting_connection_confirmation:
		"Waiting for both sides to confirm they connected",
	awaiting_feedback: "Connected — waiting for feedback",
	feedback_received: "Complete — feedback received",
	closed_feedback_incomplete: "Closed — feedback period ended",
	queue_exhausted_admin_review: "All candidates contacted — under admin review",
	closed_no_response: "Closed — no response received",
};

function resolveCheckConsentStatusOutput(
	output: CheckConsentStatusOutput,
): CheckConsentStatusResolution {
	switch (output.status) {
		case "found": {
			const label =
				WORKFLOW_STATUS_LABELS[output.workflowStatus ?? ""] ??
				output.workflowStatus ??
				UNKNOWN_WORKFLOW_STATUS_LABEL;
			return {
				response: `Your introduction is currently: ${label}.`,
				outcome: "found",
			};
		}
		case "no_workflow":
			return {
				response:
					"No active matching process for this request yet. It may still be in admin review.",
				outcome: "no_workflow",
			};
		case "not_found":
			return {
				response: "I couldn't find an introduction request with that ID.",
				outcome: "not_found",
			};
		case "error":
			return {
				response:
					"I couldn't check the status right now. Please try again in a moment.",
				outcome: "error",
			};
		default:
			return assertNever(output);
	}
}

export const checkConsentStatusDescriptor: ToolResolutionDescriptor<"checkConsentStatus"> =
	{
		toolName: "checkConsentStatus",
		schema: checkConsentStatusResultSchema,
		successOutcome: "found",
		resolve: resolveCheckConsentStatusOutput,
	};

type RespondToConsentRequestOutput =
	ToolOutputByName<"respondToConsentRequest">;
type RespondToConsentRequestResolution = Pick<
	ToolResolutionByName<"respondToConsentRequest">,
	"response" | "outcome"
>;

function resolveRespondToConsentRequestOutput(
	output: RespondToConsentRequestOutput,
): RespondToConsentRequestResolution {
	switch (output.status) {
		case "accepted":
			return {
				response:
					"Thanks for your interest! We'll be making an introduction shortly.",
				outcome: "accepted",
			};
		case "declined":
			return {
				response:
					"No problem — we respect your decision. Thanks for letting us know.",
				outcome: "declined",
			};
		case "already_resolved":
			return {
				response: "We've already recorded your response. Thanks!",
				outcome: "already_resolved",
			};
		case "not_found":
			return {
				response:
					"I couldn't find a pending consent request for you. It may have already been resolved.",
				outcome: "not_found",
			};
		case "error":
			return {
				response:
					"I couldn't process your response right now. Please try again in a moment.",
				outcome: "error",
			};
		default:
			return assertNever(output);
	}
}

export const respondToConsentRequestDescriptor: ToolResolutionDescriptor<"respondToConsentRequest"> =
	{
		toolName: "respondToConsentRequest",
		schema: respondToConsentRequestResultSchema,
		successOutcome: "accepted",
		resolve: resolveRespondToConsentRequestOutput,
	};

type ConfirmConnectionOutput = ToolOutputByName<"confirmConnection">;
type ConfirmConnectionResolution = Pick<
	ToolResolutionByName<"confirmConnection">,
	"response" | "outcome"
>;

function resolveConfirmConnectionOutput(
	output: ConfirmConnectionOutput,
): ConfirmConnectionResolution {
	switch (output.status) {
		case "confirmed":
			return {
				response:
					"Great to hear you've connected! We'll follow up with a feedback request soon.",
				outcome: "confirmed",
			};
		case "not_yet_recorded":
			return {
				response: "Got it — no rush! We'll check back in with you later.",
				outcome: "not_yet_recorded",
			};
		case "not_found":
			return {
				response:
					"I couldn't find an active introduction awaiting connection confirmation.",
				outcome: "not_found",
			};
		case "error":
			return {
				response:
					"I couldn't record your connection status right now. Please try again in a moment.",
				outcome: "error",
			};
		default:
			return assertNever(output);
	}
}

export const confirmConnectionDescriptor: ToolResolutionDescriptor<"confirmConnection"> =
	{
		toolName: "confirmConnection",
		schema: confirmConnectionResultSchema,
		successOutcome: "confirmed",
		resolve: resolveConfirmConnectionOutput,
	};

type SubmitIntroFeedbackOutput = ToolOutputByName<"submitIntroFeedback">;
type SubmitIntroFeedbackResolution = Pick<
	ToolResolutionByName<"submitIntroFeedback">,
	"response" | "outcome"
>;

function resolveSubmitIntroFeedbackOutput(
	output: SubmitIntroFeedbackOutput,
): SubmitIntroFeedbackResolution {
	switch (output.status) {
		case "recorded":
			return {
				response:
					"Thanks for sharing your feedback! Your input helps us make better introductions.",
				outcome: "recorded",
			};
		case "not_found":
			return {
				response: "I couldn't find an introduction awaiting feedback from you.",
				outcome: "not_found",
			};
		case "error":
			return {
				response:
					"I couldn't record your feedback right now. Please try again in a moment.",
				outcome: "error",
			};
		default:
			return assertNever(output);
	}
}

export const submitIntroFeedbackDescriptor: ToolResolutionDescriptor<"submitIntroFeedback"> =
	{
		toolName: "submitIntroFeedback",
		schema: submitIntroFeedbackResultSchema,
		successOutcome: "recorded",
		resolve: resolveSubmitIntroFeedbackOutput,
	};
