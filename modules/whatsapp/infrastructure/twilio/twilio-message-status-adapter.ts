import { z } from "zod";
import {
	asMessageSid,
	type MessageSid,
	ValidationError,
} from "@/modules/kernel/domain";
import { createLogger } from "@/modules/kernel/observability";
import type { MessageStatusPort } from "../../application/ports/message-status-port";
import { type DeliveryStatus, parseDeliveryStatus } from "../../domain";
import { createTwilioClient, type TwilioClient } from "./twilio-client-factory";

const logger = createLogger("twilio-message-status-adapter");

/**
 * Maps Twilio-specific statuses that aren't directly in our DeliveryStatus domain.
 * This acts as an anti-corruption layer, translating Twilio's vocabulary to our domain.
 *
 * @see https://www.twilio.com/docs/messaging/api/message-resource#message-status-values
 */
const TWILIO_STATUS_MAPPING: Record<string, DeliveryStatus> = {
	scheduled: "queued",
	receiving: "queued",
	received: "delivered",
	partially_delivered: "delivered",
};

function mapTwilioStatus(
	twilioStatus: string,
	messageSid: MessageSid,
): DeliveryStatus {
	const directMatch = parseDeliveryStatus(twilioStatus);
	if (directMatch) {
		return directMatch;
	}

	const mappedStatus = TWILIO_STATUS_MAPPING[twilioStatus];
	if (mappedStatus) {
		logger.warn({
			event: "twilio.status.mapped",
			details: { messageSid, twilioStatus, mappedTo: mappedStatus },
		});
		return mappedStatus;
	}

	logger.warn({
		event: "twilio.status.unknown",
		details: { messageSid, twilioStatus },
	});
	return "queued";
}

const TwilioMessageFetchSchema = z.object({
	sid: z.string(),
	status: z.string(),
	errorCode: z.number().nullable().optional(),
	errorMessage: z.string().nullable().optional(),
});

export interface TwilioMessageStatusAdapterDependencies {
	client?: TwilioClient;
}

export function createTwilioMessageStatusAdapter(
	dependencies: TwilioMessageStatusAdapterDependencies = {},
): MessageStatusPort {
	const client = dependencies.client ?? createTwilioClient();

	return {
		async fetchMessageStatus(messageSid: MessageSid) {
			const message = await client.messages(messageSid).fetch();
			const parsed = TwilioMessageFetchSchema.safeParse(message);
			if (!parsed.success) {
				throw new ValidationError(
					`Invalid Twilio message response for ${messageSid}`,
					{
						fieldErrors: parsed.error.flatten().fieldErrors,
						formErrors: parsed.error.flatten().formErrors,
					},
				);
			}

			const validatedSid = asMessageSid(parsed.data.sid);
			const deliveryStatus = mapTwilioStatus(parsed.data.status, validatedSid);

			return {
				messageSid: validatedSid,
				status: deliveryStatus,
				...(parsed.data.errorCode !== null &&
					parsed.data.errorCode !== undefined && {
						errorCode: String(parsed.data.errorCode),
					}),
				...(parsed.data.errorMessage && {
					errorMessage: parsed.data.errorMessage,
				}),
			};
		},
	};
}
