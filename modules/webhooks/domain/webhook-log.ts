import type { DeliveryStatus, E164PhoneNumber } from "@/modules/kernel/domain";
import { ensureNonEmptyId, type MessageSid } from "@/modules/kernel/domain";

declare const WebhookLogIdBrand: unique symbol;
export type WebhookLogId = string & {
	readonly [WebhookLogIdBrand]: typeof WebhookLogIdBrand;
};

export function asWebhookLogId(id: string): WebhookLogId {
	ensureNonEmptyId(id, "WebhookLogId");
	return id as WebhookLogId;
}

export type WebhookDirection = "inbound" | "outbound";

export const WEBHOOK_STATUSES = [
	"pending",
	"processing",
	"processed",
	"processing_error",
	"received",
	"sent",
	"not_sent",
	"send_failed",
	"typing_failed",
	"escalation_ai_failure",
	"escalation_tool_failure",
	"invalid_payload",
	"pending_log_failed",
] as const;

export type WebhookStatus = (typeof WEBHOOK_STATUSES)[number];

export interface WebhookLog {
	id: WebhookLogId;
	source: string;
	direction: WebhookDirection | null;
	status: WebhookStatus | null;
	deliveryStatus: DeliveryStatus | null;
	deliveryStatusUpdatedAt: Date | null;
	requestUrl: string | null;
	messageSid: MessageSid | null;
	fromNumber: E164PhoneNumber | null;
	toNumber: E164PhoneNumber | null;
	payload: Record<string, unknown> | null;
	error: string | null;
	createdAt: Date;
}
