import type { LanguageModelUsage, ModelMessage } from "ai";
import type {
	CheckConsentStatusResult,
	CompleteOnboardingResult,
	ConfirmConnectionToolResult,
	LookupIntroRequestsResult,
	RequestIntroResult,
	RespondToConsentRequestResult,
	SendPaymentLinkResult,
	SubmitIntroFeedbackResult,
} from "@/modules/ai";
import type { ChatId } from "@/modules/chats";
import type { MessageId } from "@/modules/kernel/domain";
import type { User } from "@/modules/users";
import type { InboundMessage } from "@/modules/whatsapp/domain";
import type { Span } from "@/modules/whatsapp/infrastructure/observability";
import type { WhatsAppAiResponderDependencies } from "./contracts-dependencies";

export interface ResponseValidationParams {
	dependencies: WhatsAppAiResponderDependencies;
	span: Span;
	chatId: ChatId;
	inboundMessageId: MessageId;
	payload: InboundMessage;
	requestUrl?: string;
	text: string;
	finishReason: string | null | undefined;
	usage: LanguageModelUsage;
	toolCalls: ReadonlyArray<{ toolName: string }>;
	toolResults: ReadonlyArray<{
		toolName: string;
		output: unknown;
	}>;
}

export interface ResponseValidationResult {
	response: string;
	success: boolean;
}

export type ParsedToolResult =
	| {
			toolName: "sendPaymentLink";
			output: SendPaymentLinkResult;
	  }
	| {
			toolName: "completeOnboarding";
			output: CompleteOnboardingResult;
	  }
	| {
			toolName: "requestIntro";
			output: RequestIntroResult;
	  }
	| {
			toolName: "lookupIntroRequests";
			output: LookupIntroRequestsResult;
	  }
	| {
			toolName: "checkConsentStatus";
			output: CheckConsentStatusResult;
	  }
	| {
			toolName: "respondToConsentRequest";
			output: RespondToConsentRequestResult;
	  }
	| {
			toolName: "confirmConnection";
			output: ConfirmConnectionToolResult;
	  }
	| {
			toolName: "submitIntroFeedback";
			output: SubmitIntroFeedbackResult;
	  };

export type ToolName = ParsedToolResult["toolName"];
export type ToolResultByName<TName extends ToolName> = Extract<
	ParsedToolResult,
	{ toolName: TName }
>;
export type ToolOutputByName<TName extends ToolName> =
	ToolResultByName<TName>["output"];

export type ToolResolutionResult =
	| {
			response: string;
			toolName: "sendPaymentLink";
			outcome: SendPaymentLinkResult["status"];
	  }
	| {
			response: string;
			toolName: "completeOnboarding";
			outcome: CompleteOnboardingResult["outcome"];
	  }
	| {
			response: string;
			toolName: "requestIntro";
			outcome: RequestIntroResult["status"];
	  }
	| {
			response: string;
			toolName: "lookupIntroRequests";
			outcome: LookupIntroRequestsResult["status"];
	  }
	| {
			response: string;
			toolName: "checkConsentStatus";
			outcome: CheckConsentStatusResult["status"];
	  }
	| {
			response: string;
			toolName: "respondToConsentRequest";
			outcome: RespondToConsentRequestResult["status"];
	  }
	| {
			response: string;
			toolName: "confirmConnection";
			outcome: ConfirmConnectionToolResult["status"];
	  }
	| {
			response: string;
			toolName: "submitIntroFeedback";
			outcome: SubmitIntroFeedbackResult["status"];
	  };

export type ToolResolutionByName<TName extends ToolName> = Extract<
	ToolResolutionResult,
	{ toolName: TName }
>;
export type ToolResolutionPayloadByName<TName extends ToolName> = Pick<
	ToolResolutionByName<TName>,
	"response" | "outcome"
>;

export type NonEmptyToolResolutions = readonly [
	ToolResolutionResult,
	...ToolResolutionResult[],
];

export interface GenerateResponseWithSpanParams {
	dependencies: WhatsAppAiResponderDependencies;
	span: Span;
	chatId: ChatId;
	inboundMessageId: MessageId;
	history: ModelMessage[];
	payload: InboundMessage;
	user: User;
	requestUrl?: string | undefined;
}

export interface GenerationSpanAttributesParams {
	span: Span;
	payload: GenerateResponseWithSpanParams["payload"];
	chatId: GenerateResponseWithSpanParams["chatId"];
	requestUrl?: string;
	modelId?: string | null;
}

export interface ResolveSystemPromptParams {
	dependencies: WhatsAppAiResponderDependencies;
	chatId: ChatId;
	history: ModelMessage[];
	user: User;
}
