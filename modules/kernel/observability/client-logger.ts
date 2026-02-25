import { type Span, SpanStatusCode, trace } from "@opentelemetry/api";
import { logToConsole } from "./console-log";
import { captureToSentry } from "./sentry-capture";
import type { LogFields, LogLevel } from "./types";

export interface ClientLogger {
	debug: (fields: LogFields) => void;
	info: (fields: LogFields) => void;
	warn: (fields: LogFields) => void;
	error: (fields: LogFields) => void;
	withSpan: <T>(
		spanName: string,
		fn: (span: Span) => T,
		attributes?: Record<string, string>,
	) => T;
}

interface EnrichedLogFields extends LogFields {
	service: string;
	timestamp: string;
	traceId?: string | undefined;
	spanId?: string | undefined;
}

const tracer = trace.getTracer("client-logger");

function getActiveSpanContext(): {
	traceId?: string;
	spanId?: string;
} {
	const span = trace.getActiveSpan();
	if (!span) {
		return {};
	}
	const ctx = span.spanContext();
	return {
		traceId: ctx.traceId,
		spanId: ctx.spanId,
	};
}

function logClient(service: string, level: LogLevel, fields: LogFields): void {
	const spanContext = getActiveSpanContext();

	const enriched: EnrichedLogFields = {
		service,
		timestamp: new Date().toISOString(),
		traceId: spanContext.traceId,
		spanId: spanContext.spanId,
		...fields,
	};

	logToConsole(service, level, enriched, fields.event);

	if (level === "error") {
		captureToSentry(
			service,
			{
				service,
				traceId: enriched.traceId,
				userId: enriched.userId,
				chatId: enriched.chatId,
			},
			fields,
			{ environment: "client" },
		);
	}
}

function endSpanWithStatus(
	span: Span,
	code: SpanStatusCode,
	message?: string,
): void {
	span.setStatus(message ? { code, message } : { code });
	span.end();
}

function handleSpanError(span: Span, error: unknown): void {
	const message = error instanceof Error ? error.message : String(error);
	const exception = error instanceof Error ? error : new Error(String(error));
	span.recordException(exception);
	endSpanWithStatus(span, SpanStatusCode.ERROR, message);
}

function withSpan<T>(
	service: string,
	spanName: string,
	fn: (span: Span) => T,
	attributes?: Record<string, string>,
): T {
	return tracer.startActiveSpan(
		`${service}.${spanName}`,
		{ attributes: { service, ...attributes } },
		(span) => {
			try {
				const result = fn(span);
				if (result instanceof Promise) {
					return result
						.then((value) => {
							endSpanWithStatus(span, SpanStatusCode.OK);
							return value;
						})
						.catch((error) => {
							handleSpanError(span, error);
							throw error;
						}) as T;
				}
				endSpanWithStatus(span, SpanStatusCode.OK);
				return result;
			} catch (error) {
				handleSpanError(span, error);
				throw error;
			}
		},
	);
}

/**
 * Create a client-side logger for use in React components.
 *
 * This logger is safe to use in "use client" components as it has no
 * server-side dependencies. It integrates with:
 * - Console logging for Vercel log ingestion
 * - Sentry for error tracking
 * - OpenTelemetry for distributed tracing
 *
 * @example
 * const logger = createClientLogger("chat.ui");
 * logger.info({ event: "button.clicked", details: { buttonId } });
 * logger.error({ event: "upload.failed", error: err.message, exception: err });
 *
 * // With tracing
 * logger.withSpan("uploadFile", async (span) => {
 *   span.setAttribute("filename", file.name);
 *   return await uploadFile(file);
 * });
 */
export function createClientLogger(service: string): ClientLogger {
	return {
		debug: (fields: LogFields) => logClient(service, "debug", fields),
		info: (fields: LogFields) => logClient(service, "info", fields),
		warn: (fields: LogFields) => logClient(service, "warn", fields),
		error: (fields: LogFields) => logClient(service, "error", fields),
		withSpan: <T>(
			spanName: string,
			fn: (span: Span) => T,
			attributes?: Record<string, string>,
		) => withSpan(service, spanName, fn, attributes),
	};
}
