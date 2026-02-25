import type { Clock } from "@/modules/kernel/application/ports/clock";
import { nodeEnv, vercelEnv } from "@/modules/kernel/config/environment";
import { getErrorNotificationsConfig } from "./config/error-notifications";
import { logToConsole } from "./console-log";
import { getRequestContext } from "./context";
import { createErrorNotifier } from "./error-notification";
import { createNoopErrorNotifier } from "./infrastructure/noop-error-notifier";
import type { ErrorNotifier } from "./ports/error-notifier";
import { captureToSentry } from "./sentry-capture";
import type { LogFields, LogLevel, RequestContext } from "./types";

const NOTIFICATION_SERVICE_PREFIX = "notifications";

export interface Logger {
	debug: (fields: LogFields) => void;
	info: (fields: LogFields) => void;
	warn: (fields: LogFields) => void;
	error: (fields: LogFields) => void;
}

export type LoggerFactory = (service: string) => Logger;

interface EnrichedLogFields extends LogFields {
	service: string;
	nodeEnv: string | undefined;
	vercelEnv: string | undefined;
	requestId?: string | undefined;
	userId?: string | undefined;
	chatId?: string | undefined;
}

export interface LoggerRuntime {
	log: (service: string, level: LogLevel, fields: LogFields) => void;
	createLogger: LoggerFactory;
}

export interface LoggerRuntimeDependencies {
	nodeEnv: string | undefined;
	vercelEnv: string | undefined;
	errorNotifier: ErrorNotifier;
	logToConsole: typeof logToConsole;
	getRequestContext: () => RequestContext | undefined;
	captureToSentry: typeof captureToSentry;
}

function enrichFields(params: {
	service: string;
	fields: LogFields;
	ctx: RequestContext | undefined;
	nodeEnv: string | undefined;
	vercelEnv: string | undefined;
}): EnrichedLogFields {
	return {
		service: params.service,
		nodeEnv: params.nodeEnv,
		vercelEnv: params.vercelEnv,
		requestId: params.ctx?.requestId ?? params.fields.requestId,
		userId: params.ctx?.userId ?? params.fields.userId,
		chatId: params.ctx?.chatId ?? params.fields.chatId,
		...params.fields,
	};
}

function shouldNotify(service: string): boolean {
	return !service.startsWith(NOTIFICATION_SERVICE_PREFIX);
}

export function createLoggerRuntime(
	dependencies: LoggerRuntimeDependencies,
): LoggerRuntime {
	function runtimeLog(
		service: string,
		level: LogLevel,
		fields: LogFields,
	): void {
		const ctx = dependencies.getRequestContext();

		const enriched = enrichFields({
			service,
			fields,
			ctx,
			nodeEnv: dependencies.nodeEnv,
			vercelEnv: dependencies.vercelEnv,
		});

		dependencies.logToConsole(service, level, enriched, fields.event);

		if (level !== "error") {
			return;
		}

		dependencies.captureToSentry(
			service,
			{
				service,
				requestId: enriched.requestId,
				userId: enriched.userId,
				chatId: enriched.chatId,
			},
			fields,
			{
				nodeEnv: dependencies.nodeEnv,
				vercelEnv: dependencies.vercelEnv,
			},
		);

		if (!shouldNotify(service)) {
			return;
		}

		dependencies.errorNotifier.notify({
			service,
			fields,
			requestId: enriched.requestId,
			userId: enriched.userId,
			chatId: enriched.chatId,
		});
	}

	return {
		log: runtimeLog,
		createLogger(service: string): Logger {
			return {
				debug: (fields: LogFields) => runtimeLog(service, "debug", fields),
				info: (fields: LogFields) => runtimeLog(service, "info", fields),
				warn: (fields: LogFields) => runtimeLog(service, "warn", fields),
				error: (fields: LogFields) => runtimeLog(service, "error", fields),
			};
		},
	};
}

function createDefaultErrorNotifier(): ErrorNotifier {
	try {
		const clock: Clock = {
			now: () => new Date(),
		};
		const config = getErrorNotificationsConfig();
		return createErrorNotifier({ clock, config });
	} catch {
		// Keep logging available even if notification wiring/config fails.
		return createNoopErrorNotifier();
	}
}

const defaultLoggerRuntime = createLoggerRuntime({
	nodeEnv,
	vercelEnv,
	errorNotifier: createDefaultErrorNotifier(),
	logToConsole,
	getRequestContext,
	captureToSentry,
});

/**
 * Log an event with structured data.
 *
 * Observability is handled via:
 * - Console logs: Captured by Vercel's log ingestion
 * - Sentry: Error events are captured with full context for alerting
 *
 * The logger automatically enriches logs with requestId from the current context.
 */
export function log(service: string, level: LogLevel, fields: LogFields): void {
	defaultLoggerRuntime.log(service, level, fields);
}

/**
 * Create a service-specific logger.
 *
 * @example
 * const chatLogger = createLogger("chat");
 * chatLogger.info({ event: "chat.message.received", details: { chatId } });
 */
export function createLogger(service: string): Logger {
	return defaultLoggerRuntime.createLogger(service);
}
