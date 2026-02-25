import { AppError } from "@/modules/kernel/domain";

export class InvalidMessageSourceError extends AppError {
	constructor(value: number | string) {
		super({
			code: "bad_request:invalid_message_source",
			message: `Invalid message source value: ${value}`,
			category: "bad_request",
			details: { value },
		});
		this.name = "InvalidMessageSourceError";
	}
}
