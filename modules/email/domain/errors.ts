import type { NormalizedEmail } from "@/modules/kernel";
import { AppError } from "@/modules/kernel/domain";

export class EmailSendFailedError extends AppError {
	constructor(params: {
		to: NormalizedEmail | readonly NormalizedEmail[];
		reason: string;
		cause?: unknown;
	}) {
		const toDisplay = Array.isArray(params.to)
			? params.to.join(", ")
			: params.to;
		super({
			code: "email:send_failed",
			message: `Failed to send email to ${toDisplay}: ${params.reason}`,
			category: "system",
			details: { to: params.to, reason: params.reason },
			cause: params.cause,
		});
		this.name = "EmailSendFailedError";
	}
}

export class EmailNotConfiguredError extends AppError {
	constructor() {
		super({
			code: "email:not_configured",
			message: "Email service is not configured",
			category: "system",
			details: { reason: "Missing RESEND_API_KEY or RESEND_EMAIL_FROM" },
		});
		this.name = "EmailNotConfiguredError";
	}
}
