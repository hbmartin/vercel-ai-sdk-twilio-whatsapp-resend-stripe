import { AppError } from "./app-error";

export class InternalError extends AppError {
	constructor(message: string, details?: Record<string, unknown>) {
		super({
			code: "system:internal",
			message,
			category: "system",
			details,
		});
		this.name = "InternalError";
	}
}

export function isInternalError(error: unknown): error is InternalError {
	return error instanceof InternalError;
}
