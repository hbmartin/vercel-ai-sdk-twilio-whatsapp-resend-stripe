import * as Sentry from "@sentry/nextjs";
import type { LogFields } from "./types";

interface SentryContext {
	service: string;
	requestId?: string | undefined;
	userId?: string | undefined;
	chatId?: string | undefined;
	traceId?: string | undefined;
}

function setOptionalTag(
	scope: Sentry.Scope,
	name: string,
	value: string | undefined,
): void {
	if (value) {
		scope.setTag(name, value);
	}
}

export function setSentryScopeTags(
	scope: Sentry.Scope,
	context: SentryContext,
	fields: LogFields,
): void {
	scope.setTag("service", context.service);
	scope.setTag("event", fields.event);
	setOptionalTag(scope, "request_id", context.requestId);
	setOptionalTag(scope, "trace_id", context.traceId);
	setOptionalTag(scope, "user_id", context.userId);
	setOptionalTag(scope, "chat_id", context.chatId);
	setOptionalTag(scope, "direction", fields.direction);
	if (fields.sentryTags) {
		for (const [tag, value] of Object.entries(fields.sentryTags)) {
			if (typeof value === "string") {
				scope.setTag(tag, value);
			}
		}
	}
}

function setExtrasFromRecord(
	scope: Sentry.Scope,
	record: Record<string, unknown>,
): void {
	for (const [key, value] of Object.entries(record)) {
		if (value !== undefined) {
			scope.setExtra(key, value);
		}
	}
}

export function setSentryScopeExtras(
	scope: Sentry.Scope,
	fields: LogFields,
	extras?: Record<string, unknown>,
): void {
	if (extras) {
		setExtrasFromRecord(scope, extras);
	}
	if (fields.details) {
		scope.setExtra("details", fields.details);
	}
	if (fields.sentryExtras) {
		setExtrasFromRecord(scope, fields.sentryExtras);
	}
}

function captureSentryError(fields: LogFields): void {
	if (fields.exception instanceof Error) {
		Sentry.captureException(fields.exception);
		return;
	}

	if (fields.error) {
		// Promote string-only logged errors to real exceptions for reliable Sentry issue tracking.
		Sentry.captureException(new Error(fields.error));
	} else {
		Sentry.captureMessage(fields.error ?? fields.event, "error");
	}
}

export function captureToSentry(
	service: string,
	context: SentryContext,
	fields: LogFields,
	extras?: Record<string, unknown>,
): void {
	try {
		Sentry.withScope((scope) => {
			setSentryScopeTags(scope, context, fields);
			setSentryScopeExtras(scope, fields, extras);
			captureSentryError(fields);
		});
	} catch (sentryError) {
		console.error(`[${service}] sentry capture failed`, {
			sentryError:
				sentryError instanceof Error
					? sentryError.message
					: String(sentryError),
			originalEvent: fields.event,
		});
	}
}
