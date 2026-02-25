import type {
	DeliveryStatus,
	E164PhoneNumber,
	MessageSid,
} from "@/modules/kernel/domain";
import type {
	WebhookDirection,
	WebhookLog,
	WebhookLogId,
	WebhookStatus,
} from "../../domain";

export type PendingLogOutcome =
	| { outcome: "created"; id: WebhookLogId }
	| { outcome: "duplicate" }
	| { outcome: "error" };

export interface CreatePendingWebhookLogParams {
	source: string;
	requestUrl: string;
	messageSid: MessageSid;
	fromNumber: E164PhoneNumber;
	toNumber: E164PhoneNumber;
	payload: Record<string, unknown>;
}

/** Base input type for webhook log operations */
export interface WebhookLogInput {
	source: string;
	messageSid?: MessageSid | null | undefined;
	direction?: WebhookDirection | null | undefined;
	status?: WebhookStatus | null | undefined;
	requestUrl?: string | null | undefined;
	fromNumber?: E164PhoneNumber | null | undefined;
	toNumber?: E164PhoneNumber | null | undefined;
	payload?: Record<string, unknown> | null | undefined;
	error?: string | null | undefined;
}

/** Input type for upsert operations that require messageSid */
export type WebhookLogInputWithMessageSid = WebhookLogInput & {
	messageSid: MessageSid;
};

export type ClaimFailureReason =
	| "already_processing"
	| "already_processed"
	| "already_claimed"
	| "processing_error"
	| "not_found"
	| "db_error";

export type ClaimOutcome =
	| { claimed: true }
	| { claimed: false; reason: ClaimFailureReason };

export interface ClaimForProcessingParams {
	messageSid: MessageSid;
	requestUrl: string;
	source: string;
}

export interface UpdateDeliveryStatusParams {
	messageSid: MessageSid;
	deliveryStatus: DeliveryStatus;
	deliveryStatusUpdatedAt: Date;
	expectedStatus?: DeliveryStatus | null | undefined;
}

export interface UpdateDeliveryStatusResult {
	previousStatus: DeliveryStatus | null;
}

export interface FindStuckDeliveryStatusesParams {
	olderThan: Date;
	limit: number;
}

export interface StuckDeliveryStatusRecord {
	messageSid: MessageSid;
	deliveryStatus: DeliveryStatus;
}

export interface CountByDeliveryStatusParams {
	since: Date;
}

export interface WebhookLogRepository {
	getByMessageSid: (messageSid: MessageSid) => Promise<WebhookLog | null>;
	getDeliveryStatus: (messageSid: MessageSid) => Promise<DeliveryStatus | null>;
	createPending: (
		params: CreatePendingWebhookLogParams,
	) => Promise<PendingLogOutcome>;
	tryClaimForProcessing: (
		params: ClaimForProcessingParams,
	) => Promise<ClaimOutcome>;
	upsertByMessageSid: (
		entry: WebhookLogInputWithMessageSid,
	) => Promise<WebhookLog | null>;
	updateDeliveryStatus: (
		params: UpdateDeliveryStatusParams,
	) => Promise<UpdateDeliveryStatusResult | null>;
	findStuckDeliveryStatuses: (
		params: FindStuckDeliveryStatusesParams,
	) => Promise<StuckDeliveryStatusRecord[]>;
	countByDeliveryStatus: (
		params: CountByDeliveryStatusParams,
	) => Promise<Partial<Record<DeliveryStatus, number>>>;
	save: (params: WebhookLogInput) => Promise<void>;
}
