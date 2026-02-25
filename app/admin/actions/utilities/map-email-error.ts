import { z } from "zod";
import { EmailNotConfiguredError, EmailSendFailedError } from "@/modules/email";

export type BaseEmailStatus =
	| "idle"
	| "success"
	| "failed"
	| "send_failed"
	| "invalid_data"
	| "forbidden"
	| "not_configured";

export function mapEmailError(error: unknown): BaseEmailStatus {
	if (error instanceof z.ZodError) {
		return "invalid_data";
	}

	if (error instanceof EmailNotConfiguredError) {
		return "not_configured";
	}

	if (error instanceof EmailSendFailedError) {
		return "send_failed";
	}

	return "failed";
}
