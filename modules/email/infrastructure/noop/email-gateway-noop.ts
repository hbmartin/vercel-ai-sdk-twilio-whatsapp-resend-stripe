import { createLogger } from "@/modules/kernel/observability";
import type { EmailGateway } from "../../application/ports/email-gateway";
import { EmailNotConfiguredError } from "../../domain";

const logger = createLogger("email.noop");

export function createEmailGatewayNoop(): EmailGateway {
	return {
		sendEmail(): Promise<never> {
			logger.warn({
				event: "email.noop.send_skipped",
				details: { reason: "Resend not configured" },
			});
			return Promise.reject(new EmailNotConfiguredError());
		},
	};
}
