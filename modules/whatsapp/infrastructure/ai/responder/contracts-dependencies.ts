import type { LanguageModelV3 } from "@ai-sdk/provider";
import type {
	CheckConsentStatusUseCase,
	ConfirmConnectionToolUseCase,
	GetPaymentLinkParams,
	LookupIntroRequestsUseCase,
	RequestIntroUseCase,
	RespondToConsentRequestUseCase,
	RsvpToEventResult,
	SendPaymentLinkResult,
	SubmitIntroFeedbackUseCase,
	UpcomingEventsFeed,
} from "@/modules/ai/tools";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { EdgeConfigPort } from "@/modules/kernel/application/ports/edge-config";
import type { E164PhoneNumber, UserId } from "@/modules/kernel/domain";
import type { CompleteOnboarding, User } from "@/modules/users";
import type { WebhookLogRepository } from "@/modules/webhooks";

export interface WhatsAppAiResponderDependencies {
	languageModel?: LanguageModelV3 | undefined;
	clock: Clock;
	edgeConfig: EdgeConfigPort;
	isDemoPhoneNumber: (phone: E164PhoneNumber) => boolean;
	webhookLogRepository: WebhookLogRepository;
	getPaymentLink?:
		| ((params: GetPaymentLinkParams) => Promise<SendPaymentLinkResult>)
		| undefined;
	listUpcomingEvents?:
		| ((params: { userId: UserId }) => Promise<UpcomingEventsFeed>)
		| undefined;
	rsvpToEvent?:
		| ((params: {
				userId: UserId;
				eventId: number;
		  }) => Promise<RsvpToEventResult>)
		| undefined;
	requestIntroduction?: RequestIntroUseCase | undefined;
	lookupIntroRequests?: LookupIntroRequestsUseCase | undefined;
	checkConsentStatus?: CheckConsentStatusUseCase | undefined;
	respondToConsentRequest?: RespondToConsentRequestUseCase | undefined;
	confirmConnection?: ConfirmConnectionToolUseCase | undefined;
	submitIntroFeedback?: SubmitIntroFeedbackUseCase | undefined;
	completeOnboarding: (
		params: CompleteOnboarding.Params,
	) => Promise<CompleteOnboarding.Result>;
	resolveEnrichedFields?:
		| ((user: User) => Promise<Record<string, string> | undefined>)
		| undefined;
}
