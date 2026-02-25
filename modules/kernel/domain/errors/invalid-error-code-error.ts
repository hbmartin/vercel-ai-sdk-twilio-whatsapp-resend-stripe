import { AppError } from "./app-error";

export class InvalidErrorCodeError extends AppError {
	constructor(errorCode: string) {
		super({
			code: "bad_request:api",
			message: `Invalid error code: ${errorCode}`,
			category: "bad_request",
			details: { errorCode },
		});
		this.name = "InvalidErrorCodeError";
	}
}
