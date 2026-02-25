import { AppError } from "./app-error";

/**
 * Error thrown when an ID fails validation.
 * Used for branded ID types that must meet specific format requirements.
 */
export class IdValidationError extends AppError {
	constructor(typeName: string, value: unknown, reason?: string) {
		super({
			code: "bad_request:id_validation",
			message: reason ?? `Invalid ${typeName}`,
			category: "bad_request",
			details: { typeName, value: String(value) },
		});
		this.name = "IdValidationError";
	}
}
