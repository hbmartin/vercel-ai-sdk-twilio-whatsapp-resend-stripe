import { z } from "zod";

export const DELIVERY_STATUS_ORDER = [
	"queued",
	"accepted",
	"sending",
	"sent",
	"delivered",
	"read",
] as const;

// If modified, update get-delivery-status-summary.ts which sums these for reporting
export const TERMINAL_FAILURE_STATUSES = [
	"failed",
	"undelivered",
	"canceled",
] as const;

export const TERMINAL_SUCCESS_STATUSES = ["delivered", "read"] as const;

export const TERMINAL_STATUSES = [
	...TERMINAL_FAILURE_STATUSES,
	...TERMINAL_SUCCESS_STATUSES,
] as const;

export type ProgressDeliveryStatus = (typeof DELIVERY_STATUS_ORDER)[number];
export type TerminalFailureStatus = (typeof TERMINAL_FAILURE_STATUSES)[number];
export type TerminalSuccessStatus = (typeof TERMINAL_SUCCESS_STATUSES)[number];
export type TerminalStatus = (typeof TERMINAL_STATUSES)[number];
export type DeliveryStatus = ProgressDeliveryStatus | TerminalFailureStatus;

export const DeliveryStatusSchema = z.enum([
	...DELIVERY_STATUS_ORDER,
	...TERMINAL_FAILURE_STATUSES,
]);

export function parseDeliveryStatus(value: string): DeliveryStatus | undefined {
	const result = DeliveryStatusSchema.safeParse(value);
	return result.success ? result.data : undefined;
}
