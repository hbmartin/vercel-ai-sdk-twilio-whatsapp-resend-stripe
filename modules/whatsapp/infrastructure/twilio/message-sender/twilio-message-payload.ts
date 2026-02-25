import type { MessageListInstanceCreateOptions } from "twilio/lib/rest/api/v2010/account/message";
import type { E164PhoneNumber } from "@/modules/kernel/domain";
import type { WhatsAppNumber } from "@/modules/whatsapp/domain";
import { hasWhatsAppPrefix, toWhatsAppNumber } from "@/modules/whatsapp/domain";
import {
	logWhatsAppEvent,
	type WhatsAppCorrelationIds,
} from "@/modules/whatsapp/infrastructure/observability";
import { getLazyTwilioConfig } from "../twilio-client-factory";

interface BuildTwilioMessagePayloadParams {
	to: E164PhoneNumber | WhatsAppNumber;
	from?: E164PhoneNumber | WhatsAppNumber | undefined;
	response: string;
	correlation?: WhatsAppCorrelationIds | undefined;
}

interface BuildTwilioMessagePayloadResult {
	payload: MessageListInstanceCreateOptions;
	fromNumber?: E164PhoneNumber | WhatsAppNumber | undefined;
	messagingServiceSid?: string | undefined;
}

export function buildTwilioMessagePayload(
	params: BuildTwilioMessagePayloadParams,
): BuildTwilioMessagePayloadResult {
	const { to, response, correlation } = params;
	const config = getLazyTwilioConfig();
	const messagingServiceSid = config.messagingServiceSid ?? undefined;
	const fromNumberParamsOrConfig = params.from ?? config.whatsappFrom;
	const fromNumber =
		hasWhatsAppPrefix(to) && fromNumberParamsOrConfig
			? toWhatsAppNumber(fromNumberParamsOrConfig)
			: (fromNumberParamsOrConfig ?? undefined);

	const payload: MessageListInstanceCreateOptions = {
		to,
		body: response,
		statusCallback: config.statusCallbackUrl,
	};

	if (messagingServiceSid) {
		payload.messagingServiceSid = messagingServiceSid;
	}

	// Always include from for WhatsApp - ensures correct channel routing
	// even when using a Messaging Service
	if (fromNumber) {
		payload.from = fromNumber;
	} else {
		logWhatsAppEvent("warn", {
			event: "twilio.outbound.missing_from",
			direction: "outbound",
			...correlation,
			toNumber: to,
			details: {
				messagingServiceSid,
				configuredWhatsappFrom: config.whatsappFrom,
				reason:
					"No from number specified - Messaging Service may route to wrong channel",
			},
		});
	}

	return { payload, fromNumber, messagingServiceSid };
}
