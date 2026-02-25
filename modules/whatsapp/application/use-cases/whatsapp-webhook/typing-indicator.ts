import type { MessageSid } from "@/modules/kernel/domain";
import type { WebhookLogRepository } from "@/modules/webhooks";
import type { WhatsAppLogger } from "../../ports/whatsapp-logger";
import type { WhatsAppMessenger } from "../../ports/whatsapp-messenger";
import { saveTypingFailedLog } from "./webhook-logging";

export async function trySendTypingIndicator(params: {
	messenger: WhatsAppMessenger;
	messageSid: MessageSid;
	logger: WhatsAppLogger;
	webhookLogRepository: WebhookLogRepository;
}): Promise<void> {
	try {
		await params.messenger.sendTypingIndicator(params.messageSid);
	} catch (error) {
		const errorMessage = error instanceof Error ? error.message : String(error);

		params.logger.log("error", {
			event: "whatsapp.typing.failed",
			direction: "outbound",
			error: errorMessage,
			details: { messageSid: params.messageSid },
		});
		await saveTypingFailedLog({
			webhookLogRepository: params.webhookLogRepository,
			messageSid: params.messageSid,
			error: errorMessage,
		});
	}
}
