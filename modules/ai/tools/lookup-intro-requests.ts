import { tool } from "ai";
import type { UserId } from "@/modules/kernel/domain";
import {
	LOOKUP_INTRO_REQUESTS_TOOL_DESCRIPTION,
	type LookupIntroRequestsResult,
	type LookupIntroRequestsUseCase,
	lookupIntroRequestsInputSchema,
} from "./lookup-intro-requests-contract";
import { createToolErrorLogger } from "./tool-error-logging";

const logError = createToolErrorLogger("lookup-intro-requests");

export interface CreateLookupIntroRequestsToolDependencies {
	userId: UserId;
	lookupIntroRequests: LookupIntroRequestsUseCase;
}

const MODEL_OUTPUT_MESSAGES = {
	none: "No introduction requests found. Let the user know they can ask for an introduction anytime.",
	error:
		"Could not look up introduction requests right now. Ask user to try again.",
} as const;

function formatModelValue(output: LookupIntroRequestsResult): string {
	if (output.status === "found") {
		return `Found ${output.requests.length} introduction request(s). Share the status with the user.`;
	}
	return MODEL_OUTPUT_MESSAGES[output.status];
}

export function createLookupIntroRequestsTool(
	dependencies: CreateLookupIntroRequestsToolDependencies,
) {
	return tool({
		description: LOOKUP_INTRO_REQUESTS_TOOL_DESCRIPTION,
		inputSchema: lookupIntroRequestsInputSchema,
		execute: async (): Promise<LookupIntroRequestsResult> => {
			try {
				const result = await dependencies.lookupIntroRequests({
					userId: dependencies.userId,
				});
				if (result.requests.length === 0) {
					return { status: "none" };
				}
				return { status: "found", requests: result.requests };
			} catch (error) {
				logError(error);
				return { status: "error" };
			}
		},
		toModelOutput: ({ output }) => ({
			type: "text" as const,
			value: formatModelValue(output),
		}),
	});
}
