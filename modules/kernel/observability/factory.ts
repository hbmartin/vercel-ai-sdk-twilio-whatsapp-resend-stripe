import { logToConsole } from "./console-log";
import { getRequestContext } from "./context";
import { createLoggerRuntime, type LoggerRuntime } from "./logger";
import type { ErrorNotifier } from "./ports/error-notifier";
import { captureToSentry } from "./sentry-capture";
import type { RequestContext } from "./types";

export interface ObservabilityDependencies {
	errorNotifier: ErrorNotifier;
	nodeEnv?: string | undefined;
	vercelEnv?: string | undefined;
	logToConsole?: typeof logToConsole;
	getRequestContext?: () => RequestContext | undefined;
	captureToSentry?: typeof captureToSentry;
}

export interface Observability extends LoggerRuntime {
	errorNotifier: ErrorNotifier;
}

export function createObservability(
	dependencies: ObservabilityDependencies,
): Observability {
	const runtime = createLoggerRuntime({
		nodeEnv: dependencies.nodeEnv,
		vercelEnv: dependencies.vercelEnv,
		errorNotifier: dependencies.errorNotifier,
		logToConsole: dependencies.logToConsole ?? logToConsole,
		getRequestContext: dependencies.getRequestContext ?? getRequestContext,
		captureToSentry: dependencies.captureToSentry ?? captureToSentry,
	});

	return {
		...runtime,
		errorNotifier: dependencies.errorNotifier,
	};
}
