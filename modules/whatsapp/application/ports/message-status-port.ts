import type { MessageSid } from "@/modules/kernel/domain";
import type { DeliveryStatus } from "../../domain";

export interface TwilioMessageStatusResult {
	messageSid: MessageSid;
	status: DeliveryStatus;
	errorCode?: string | undefined;
	errorMessage?: string | undefined;
}

export interface MessageStatusPort {
	fetchMessageStatus: (
		messageSid: MessageSid,
	) => Promise<TwilioMessageStatusResult>;
}
