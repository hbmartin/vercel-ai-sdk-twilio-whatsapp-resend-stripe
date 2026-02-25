import { createLogger } from "@/modules/kernel/observability";

export function createToolErrorLogger(
	toolName: string,
): (error: unknown) => void {
	const logger = createLogger(`ai.tools.${toolName}`);

	return function logToolError(error: unknown): void {
		logger.error({
			event: `${toolName}.unexpected-error`,
			error: error instanceof Error ? error.message : String(error),
			exception: error,
		});
	};
}
