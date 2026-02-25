import type { UserId } from "@/modules/kernel/domain";
import { createStatusMappedTool } from "./create-status-mapped-tool";
import {
	RESPOND_TO_CONSENT_REQUEST_TOOL_DESCRIPTION,
	type RespondToConsentRequestResult,
	type RespondToConsentRequestUseCase,
	respondToConsentRequestInputSchema,
} from "./respond-to-consent-request-contract";

export interface CreateRespondToConsentRequestToolDependencies {
	userId: UserId;
	respondToConsentRequest: RespondToConsentRequestUseCase;
}

const STATUS_MESSAGES: Record<RespondToConsentRequestResult["status"], string> =
	{
		accepted:
			"The user accepted the introduction. An introduction will be made shortly.",
		declined:
			"The user declined the introduction. Their decision has been recorded.",
		already_resolved:
			"This consent request has already been resolved. Let the user know.",
		not_found:
			"No pending consent request found for this user. They may not have one pending.",
		error: "Something went wrong. Ask the user to try again.",
	};

export function createRespondToConsentRequestTool(
	dependencies: CreateRespondToConsentRequestToolDependencies,
) {
	return createStatusMappedTool<
		typeof respondToConsentRequestInputSchema,
		RespondToConsentRequestResult
	>({
		toolName: "respond-to-consent-request",
		description: RESPOND_TO_CONSENT_REQUEST_TOOL_DESCRIPTION,
		inputSchema: respondToConsentRequestInputSchema,
		messages: STATUS_MESSAGES,
		errorResult: () => ({ status: "error" as const }),
		async execute(input) {
			const result = await dependencies.respondToConsentRequest({
				userId: dependencies.userId,
				response: input.response,
			});
			return { status: result.outcome };
		},
	});
}
