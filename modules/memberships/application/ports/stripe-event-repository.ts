import type { StripeEventId } from "../../domain";

export type StripeWebhookEvent =
	| {
			id: string;
			stripeEventId: StripeEventId;
			eventType: string;
			status: "pending" | "processing";
			payload: unknown;
			error: null;
			processedAt: null;
			createdAt: Date;
	  }
	| {
			id: string;
			stripeEventId: StripeEventId;
			eventType: string;
			status: "processed";
			payload: unknown;
			error: null;
			processedAt: Date;
			createdAt: Date;
	  }
	| {
			id: string;
			stripeEventId: StripeEventId;
			eventType: string;
			status: "error";
			payload: unknown;
			error: string;
			processedAt: Date | null;
			createdAt: Date;
	  };

export interface CreateStripeEventParams {
	stripeEventId: StripeEventId;
	eventType: string;
	payload: unknown;
}

export type MarkProcessingResult =
	| { outcome: "created" }
	| { outcome: "duplicate"; status: "pending" | "processing" | "processed" }
	| { outcome: "retry" }
	| { outcome: "error"; error: Error };

export interface StripeEventRepository {
	markProcessingIfNotProcessed(
		params: CreateStripeEventParams,
	): Promise<MarkProcessingResult>;
	markProcessed(stripeEventId: StripeEventId): Promise<void>;
	markError(stripeEventId: StripeEventId, error: string): Promise<void>;
	getByStripeEventId(
		stripeEventId: StripeEventId,
	): Promise<StripeWebhookEvent | null>;
}
