import type { UserId } from "@/modules/kernel/domain";
import {
	CONFIRM_CONNECTION_TOOL_DESCRIPTION,
	type ConfirmConnectionToolResult,
	type ConfirmConnectionToolUseCase,
	confirmConnectionInputSchema,
} from "./confirm-connection-contract";
import { createStatusMappedTool } from "./create-status-mapped-tool";

export interface CreateConfirmConnectionToolDependencies {
	userId: UserId;
	confirmConnection: ConfirmConnectionToolUseCase;
}

const STATUS_MESSAGES: Record<ConfirmConnectionToolResult["status"], string> = {
	confirmed:
		"The user confirmed they connected. We'll follow up with feedback soon.",
	not_yet_recorded:
		"Noted that the connection hasn't happened yet. We'll check back later.",
	not_found:
		"No active introduction awaiting connection confirmation for this user.",
	error: "Something went wrong. Ask the user to try again.",
};

export function createConfirmConnectionTool(
	dependencies: CreateConfirmConnectionToolDependencies,
) {
	return createStatusMappedTool<
		typeof confirmConnectionInputSchema,
		ConfirmConnectionToolResult
	>({
		toolName: "confirm-connection",
		description: CONFIRM_CONNECTION_TOOL_DESCRIPTION,
		inputSchema: confirmConnectionInputSchema,
		messages: STATUS_MESSAGES,
		errorResult: () => ({ status: "error" as const }),
		async execute(input) {
			const result = await dependencies.confirmConnection({
				userId: dependencies.userId,
				confirmed: input.confirmed,
			});
			return { status: result.outcome };
		},
	});
}
