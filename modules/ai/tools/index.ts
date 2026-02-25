export type {
	RsvpToEventResult,
	UpcomingEventsFeed,
} from "@/modules/events";
export { completeOnboardingResultSchema } from "@/modules/users";
export { createCheckConsentStatusTool } from "./check-consent-status";
export {
	type CheckConsentStatusResult,
	type CheckConsentStatusUseCase,
	checkConsentStatusResultSchema,
} from "./check-consent-status-contract";
export {
	type CompleteOnboardingResult,
	createCompleteOnboardingTool,
} from "./complete-onboarding";
export {
	COMPLETE_ONBOARDING_TOOL_DESCRIPTION,
	completeOnboardingInputSchema,
} from "./complete-onboarding-contract";
export { createConfirmConnectionTool } from "./confirm-connection";
export {
	type ConfirmConnectionToolResult,
	type ConfirmConnectionToolUseCase,
	confirmConnectionResultSchema,
} from "./confirm-connection-contract";
export { createListUpcomingEventsTool } from "./list-upcoming-events";
export { createLookupIntroRequestsTool } from "./lookup-intro-requests";
export {
	type LookupIntroRequestsResult,
	type LookupIntroRequestsUseCase,
	lookupIntroRequestsResultSchema,
} from "./lookup-intro-requests-contract";
export {
	type SendPaymentLinkResult,
	sendPaymentLinkResultSchema,
} from "./payment-link-result";
export { createRequestIntroTool } from "./request-intro";
export {
	REQUEST_INTRO_TOOL_DESCRIPTION,
	type RequestIntroInput,
	type RequestIntroResult,
	type RequestIntroUseCase,
	requestIntroInputSchema,
	requestIntroResultSchema,
} from "./request-intro-contract";
export { createRespondToConsentRequestTool } from "./respond-to-consent-request";
export {
	type RespondToConsentRequestResult,
	type RespondToConsentRequestUseCase,
	respondToConsentRequestResultSchema,
} from "./respond-to-consent-request-contract";
export { createRsvpToEventTool } from "./rsvp-to-event";
export { createSendPaymentLinkTool } from "./send-payment-link";
export type { GetPaymentLinkParams } from "./send-payment-link-contract";
export { createSubmitIntroFeedbackTool } from "./submit-intro-feedback";
export {
	type SubmitIntroFeedbackResult,
	type SubmitIntroFeedbackUseCase,
	submitIntroFeedbackResultSchema,
} from "./submit-intro-feedback-contract";

import type { ToolSet } from "ai";
import type { EventsPort } from "@/modules/events";
import type { UserId, UserStatus } from "@/modules/kernel/domain";
import { isPendingPaymentUserStatus } from "@/modules/kernel/domain";
import type { CompleteOnboarding, OnboardingRecord } from "@/modules/users";
import { createCheckConsentStatusTool } from "./check-consent-status";
import type { CheckConsentStatusUseCase } from "./check-consent-status-contract";
import { createCompleteOnboardingTool } from "./complete-onboarding";
import { createConfirmConnectionTool } from "./confirm-connection";
import type { ConfirmConnectionToolUseCase } from "./confirm-connection-contract";
import { createListUpcomingEventsTool } from "./list-upcoming-events";
import { createLookupIntroRequestsTool } from "./lookup-intro-requests";
import type { LookupIntroRequestsUseCase } from "./lookup-intro-requests-contract";
import type { SendPaymentLinkResult } from "./payment-link-result";
import { createRequestIntroTool } from "./request-intro";
import type { RequestIntroUseCase } from "./request-intro-contract";
import { createRespondToConsentRequestTool } from "./respond-to-consent-request";
import type { RespondToConsentRequestUseCase } from "./respond-to-consent-request-contract";
import { createRsvpToEventTool } from "./rsvp-to-event";
import { createSendPaymentLinkTool } from "./send-payment-link";
import type { GetPaymentLinkParams } from "./send-payment-link-contract";
import { createSubmitIntroFeedbackTool } from "./submit-intro-feedback";
import type { SubmitIntroFeedbackUseCase } from "./submit-intro-feedback-contract";

interface CreateToolsForUserParams {
	user: {
		id: UserId;
		status: UserStatus;
		onboardingProfile: OnboardingRecord | undefined;
		onboardingSummary: string | undefined;
	};
	getPaymentLink?: (
		params: GetPaymentLinkParams,
	) => Promise<SendPaymentLinkResult>;
	listUpcomingEvents?: EventsPort["listUpcomingEvents"];
	rsvpToEvent?: EventsPort["rsvpToEvent"];
	requestIntroduction?: RequestIntroUseCase;
	lookupIntroRequests?: LookupIntroRequestsUseCase;
	checkConsentStatus?: CheckConsentStatusUseCase;
	respondToConsentRequest?: RespondToConsentRequestUseCase;
	confirmConnection?: ConfirmConnectionToolUseCase;
	submitIntroFeedback?: SubmitIntroFeedbackUseCase;
	completeOnboarding: (
		params: CompleteOnboarding.Params,
	) => Promise<CompleteOnboarding.Result>;
}

export function createToolsForUser(params: CreateToolsForUserParams): ToolSet {
	if (!(params.user.onboardingProfile && params.user.onboardingSummary)) {
		return {
			completeOnboarding: createCompleteOnboardingTool({
				userId: params.user.id,
				completeOnboarding: params.completeOnboarding,
			}),
		};
	}
	if (isPendingPaymentUserStatus(params.user.status) && params.getPaymentLink) {
		return {
			sendPaymentLink: createSendPaymentLinkTool({
				userId: params.user.id,
				getPaymentLink: params.getPaymentLink,
			}),
		};
	}
	if (params.user.status === "active") {
		return buildActiveUserTools(params);
	}
	return {};
}

function buildActiveUserTools(params: CreateToolsForUserParams): ToolSet {
	const userId = params.user.id;
	const tools: ToolSet = {};
	if (params.listUpcomingEvents) {
		tools["listUpcomingEvents"] = createListUpcomingEventsTool({
			userId,
			listUpcomingEvents: params.listUpcomingEvents,
		});
	}
	if (params.rsvpToEvent) {
		tools["rsvpToEvent"] = createRsvpToEventTool({
			userId,
			rsvpToEvent: params.rsvpToEvent,
		});
	}
	if (params.requestIntroduction) {
		tools["requestIntro"] = createRequestIntroTool({
			userId,
			requestIntroduction: params.requestIntroduction,
		});
	}
	if (params.lookupIntroRequests) {
		tools["lookupIntroRequests"] = createLookupIntroRequestsTool({
			userId,
			lookupIntroRequests: params.lookupIntroRequests,
		});
	}
	if (params.checkConsentStatus) {
		tools["checkConsentStatus"] = createCheckConsentStatusTool({
			userId,
			checkConsentStatus: params.checkConsentStatus,
		});
	}
	if (params.respondToConsentRequest) {
		tools["respondToConsentRequest"] = createRespondToConsentRequestTool({
			userId,
			respondToConsentRequest: params.respondToConsentRequest,
		});
	}
	if (params.confirmConnection) {
		tools["confirmConnection"] = createConfirmConnectionTool({
			userId,
			confirmConnection: params.confirmConnection,
		});
	}
	if (params.submitIntroFeedback) {
		tools["submitIntroFeedback"] = createSubmitIntroFeedbackTool({
			userId,
			submitIntroFeedback: params.submitIntroFeedback,
		});
	}
	return tools;
}
