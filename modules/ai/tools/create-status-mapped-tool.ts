import { tool } from "ai";
import type { z } from "zod";
import { createToolErrorLogger } from "./tool-error-logging";

interface StatusMappedToolConfig<
	TInput extends z.ZodType,
	TResult extends { status: string },
> {
	toolName: string;
	description: string;
	inputSchema: TInput;
	messages: Record<TResult["status"], string>;
	execute: (input: z.infer<TInput>) => Promise<TResult>;
	errorResult: () => TResult;
}

export function createStatusMappedTool<
	TInput extends z.ZodType,
	TResult extends { status: string },
>(config: StatusMappedToolConfig<TInput, TResult>) {
	const logError = createToolErrorLogger(config.toolName);

	const toolConfig = {
		description: config.description,
		inputSchema: config.inputSchema,
		execute: async (input: z.infer<TInput>): Promise<TResult> => {
			try {
				return await config.execute(input);
			} catch (error) {
				logError(error);
				return config.errorResult();
			}
		},
		toModelOutput: ({ output }: { output: TResult }) => ({
			type: "text" as const,
			value:
				(config.messages as Record<string, string>)[output.status] ??
				"Something went wrong. Please try again.",
		}),
	};

	// The ai SDK's tool() infers INPUT from a concrete schema, which
	// doesn't resolve through our generic TInput. Config interface
	// enforces correct types at each call-site.
	return tool(toolConfig as never);
}
