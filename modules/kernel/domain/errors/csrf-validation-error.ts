import { AppError } from "./app-error";

export class CsrfValidationError extends AppError {
	constructor(details?: Record<string, unknown>) {
		super({
			code: "forbidden:api",
			message: "CSRF validation failed.",
			category: "forbidden",
			details,
		});
		this.name = "CsrfValidationError";
	}
}
