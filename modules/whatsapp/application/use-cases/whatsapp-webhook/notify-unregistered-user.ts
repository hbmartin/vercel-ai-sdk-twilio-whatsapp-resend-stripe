import type { E164PhoneNumber } from "@/modules/kernel/domain";
import type { WebhookLogRepository } from "@/modules/webhooks";
import type { WhatsAppNumber } from "../../../domain";
import type {
	WhatsAppCorrelationIds,
	WhatsAppLogger,
} from "../../ports/whatsapp-logger";
import type { WhatsAppMessenger } from "../../ports/whatsapp-messenger";
import { UNREGISTERED_USER_RESPONSE } from "./constants";
import { saveOutboundWebhookLog, saveSendFailedLog } from "./webhook-logging";

export async function notifyUnregisteredUser(params: {
	messenger: WhatsAppMessenger;
	webhookLogRepository: WebhookLogRepository;
	to: WhatsAppNumber | E164PhoneNumber;
	from: WhatsAppNumber | E164PhoneNumber;
	correlation: WhatsAppCorrelationIds;
	logger: WhatsAppLogger;
}): Promise<void> {
	try {
		const result = await params.messenger.sendMessageWithRetry({
			to: params.to,
			from: params.from,
			response: UNREGISTERED_USER_RESPONSE,
			correlation: params.correlation,
		});
		params.logger.log("info", {
			event: "whatsapp.processing.unregistered_user_notified",
			direction: "outbound",
			...params.correlation,
			toNumber: params.to,
		});
		try {
			await saveOutboundWebhookLog({
				webhookLogRepository: params.webhookLogRepository,
				requestUrl: undefined,
				fromNumber: params.from,
				toNumber: params.to,
				response: UNREGISTERED_USER_RESPONSE,
				messageSid: result.sid,
			});
		} catch (logError) {
			params.logger.log("error", {
				event: "whatsapp.processing.outbound_log_persist_failed",
				direction: "outbound",
				...params.correlation,
				error: logError instanceof Error ? logError.message : String(logError),
			});
		}
	} catch (sendError) {
		const errorMessage =
			sendError instanceof Error ? sendError.message : String(sendError);
		params.logger.log("error", {
			event: "whatsapp.processing.unregistered_user_notify_failed",
			direction: "outbound",
			...params.correlation,
			error: errorMessage,
		});
		try {
			await saveSendFailedLog({
				webhookLogRepository: params.webhookLogRepository,
				from: params.from,
				to: params.to,
				response: UNREGISTERED_USER_RESPONSE,
				error: errorMessage,
				errorDetails: {
					event: "whatsapp.processing.unregistered_user_notify_failed",
					...params.correlation,
				},
			});
		} catch (logError) {
			params.logger.log("warn", {
				event: "whatsapp.processing.send_failed_log_persist_failed",
				direction: "outbound",
				fromNumber: params.from,
				toNumber: params.to,
				error: logError instanceof Error ? logError.message : String(logError),
			});
		}
	}
}
