import { tool } from "ai";
import type { UserId } from "@/modules/kernel/domain";
import { createLogger } from "@/modules/kernel/observability";
import {
	REQUEST_INTRO_TOOL_DESCRIPTION,
	type RequestIntroResult,
	type RequestIntroUseCase,
	requestIntroInputSchema,
} from "./request-intro-contract";

const logger = createLogger("ai.tools.request-intro");

export interface CreateRequestIntroToolDependencies {
	userId: UserId;
	requestIntroduction: RequestIntroUseCase;
}

export function createRequestIntroTool(
	dependencies: CreateRequestIntroToolDependencies,
) {
	return tool({
		description: REQUEST_INTRO_TOOL_DESCRIPTION,
		inputSchema: requestIntroInputSchema,
		execute: async (input): Promise<RequestIntroResult> => {
			try {
				const result = await dependencies.requestIntroduction({
					requesterUserId: dependencies.userId,
					originalMessages: input.original_messages.map((message) => ({
						...(message.message_id ? { messageId: message.message_id } : {}),
						text: message.text,
						...(message.created_at ? { createdAt: message.created_at } : {}),
						channel: "chat",
						...(message.metadata ? { metadata: message.metadata } : {}),
					})),
					structuredCriteria: input.structured_data,
				});
				switch (result.outcome) {
					case "submitted":
						return {
							status: "submitted",
							requestId: result.requestId,
						};
					case "limit_reached":
						return {
							status: "limit_reached",
							limit: result.limit,
						};
				}
			} catch (error) {
				logger.error({
					event: "request-intro.unexpected-error",
					error: error instanceof Error ? error.message : String(error),
					exception: error,
				});
				return {
					status: "error",
				};
			}
		},
		toModelOutput: ({ output }) => {
			switch (output.status) {
				case "submitted":
					return {
						type: "text" as const,
						value:
							"Introduction request submitted successfully. Tell the user their request is now in admin review.",
					};
				case "limit_reached":
					return {
						type: "text" as const,
						value: `User reached max open introduction requests (${output.limit}).`,
					};
				case "error":
					return {
						type: "text" as const,
						value:
							"Introduction request failed unexpectedly. Ask user to retry in a moment.",
					};
			}
		},
	});
}
