import type { Span } from "@opentelemetry/api";
import { AppError } from "../domain";

class UnknownExceptionError extends AppError {
	constructor(originalValue: unknown) {
		super({
			code: "UNKNOWN_EXCEPTION",
			message: String(originalValue),
			category: "system",
			cause: originalValue,
		});
		this.name = "UnknownExceptionError";
	}
}

export function toRecordableException(error: unknown): Error {
	if (error instanceof Error) {
		return error;
	}
	return new UnknownExceptionError(error);
}

export function recordSpanException(span: Span, error: unknown): void {
	span.recordException(toRecordableException(error));
}
