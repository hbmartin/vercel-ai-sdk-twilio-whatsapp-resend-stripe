import { tool } from "ai";
import type { UserId } from "@/modules/kernel/domain";
import {
	CHECK_CONSENT_STATUS_TOOL_DESCRIPTION,
	type CheckConsentStatusResult,
	type CheckConsentStatusUseCase,
	checkConsentStatusInputSchema,
} from "./check-consent-status-contract";
import { createToolErrorLogger } from "./tool-error-logging";

const logError = createToolErrorLogger("check-consent-status");

export interface CreateCheckConsentStatusToolDependencies {
	userId: UserId;
	checkConsentStatus: CheckConsentStatusUseCase;
}

type NonFoundStatus = Exclude<CheckConsentStatusResult["status"], "found">;

const STATUS_MESSAGES: { [K in NonFoundStatus]: string } = {
	no_workflow:
		"No active consent workflow for this request yet. It may still be in admin review.",
	not_found:
		"Could not find an introduction request with that ID. Ask the user to verify.",
	error: "Could not check consent status right now. Ask user to try again.",
};

function mapUseCaseResult(
	result: Awaited<ReturnType<CheckConsentStatusUseCase>>,
): CheckConsentStatusResult {
	if (result.outcome === "found") {
		return {
			status: "found",
			workflowStatus: result.workflowStatus ?? "unknown",
			candidatePosition: result.candidatePosition,
			totalCandidates: result.totalCandidates,
		};
	}
	return { status: result.outcome };
}

function resolveModelOutputValue(output: CheckConsentStatusResult): string {
	if (output.status === "found") {
		return `Workflow status: ${output.workflowStatus}. Share a user-friendly update.`;
	}
	return STATUS_MESSAGES[output.status];
}

export function createCheckConsentStatusTool(
	dependencies: CreateCheckConsentStatusToolDependencies,
) {
	return tool({
		description: CHECK_CONSENT_STATUS_TOOL_DESCRIPTION,
		inputSchema: checkConsentStatusInputSchema,
		execute: async (input): Promise<CheckConsentStatusResult> => {
			try {
				const result = await dependencies.checkConsentStatus({
					userId: dependencies.userId,
					requestId: input.request_id,
				});
				return mapUseCaseResult(result);
			} catch (error) {
				logError(error);
				return { status: "error" };
			}
		},
		toModelOutput: ({ output }) => ({
			type: "text" as const,
			value: resolveModelOutputValue(output),
		}),
	});
}
