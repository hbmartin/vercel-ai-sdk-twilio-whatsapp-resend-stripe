import { getAttemptsFromError } from "@/modules/kernel/application/retry";
import type { E164PhoneNumber } from "@/modules/kernel/domain";
import type { WebhookLogRepository } from "@/modules/webhooks";
import type { WhatsAppNumber } from "../../../domain";
import type {
	WhatsAppCorrelationIds,
	WhatsAppLogger,
} from "../../ports/whatsapp-logger";
import type {
	SendWhatsAppMessageResult,
	WhatsAppMessenger,
} from "../../ports/whatsapp-messenger";
import { saveSendFailedLog } from "./webhook-logging";

export async function trySendWhatsAppMessageWithRetry(params: {
	messenger: WhatsAppMessenger;
	to: E164PhoneNumber | WhatsAppNumber;
	from: E164PhoneNumber | WhatsAppNumber;
	response: string;
	correlation: WhatsAppCorrelationIds;
	logger: WhatsAppLogger;
	webhookLogRepository: WebhookLogRepository;
}): Promise<SendWhatsAppMessageResult | null> {
	try {
		return await params.messenger.sendMessageWithRetry({
			to: params.to,
			from: params.from,
			response: params.response,
			correlation: params.correlation,
		});
	} catch (error) {
		const errorMessage = error instanceof Error ? error.message : String(error);
		const messengerMetadata = params.messenger.getErrorMetadata(error);
		const attempts = getAttemptsFromError(error);
		const errorDetails = {
			attempts,
			twilioStatus: messengerMetadata?.status,
			twilioCode: messengerMetadata?.code,
			twilioMoreInfo: messengerMetadata?.moreInfo,
			twilioDetails: messengerMetadata?.details,
		};
		const hasErrorDetails = Object.values(errorDetails).some(
			(value) => value !== undefined,
		);

		params.logger.log("error", {
			event: "whatsapp.outbound.send_failed",
			direction: "outbound",
			...params.correlation,
			toNumber: params.to,
			fromNumber: params.from,
			error: errorMessage,
			details: hasErrorDetails ? errorDetails : undefined,
		});
		await saveSendFailedLog({
			webhookLogRepository: params.webhookLogRepository,
			from: params.from,
			to: params.to,
			response: params.response,
			error: errorMessage,
			errorDetails: hasErrorDetails ? errorDetails : undefined,
		});
		return null;
	}
}
