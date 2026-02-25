import { z } from "zod";
import { StripeGatewayRequestFailedError } from "../../../domain";

export interface StripeErrorDetails {
	message: string;
	statusCode?: number | undefined;
	stripeCode?: string | undefined;
	stripeType?: string | undefined;
	requestId?: string | undefined;
}

const stripeErrorSchema = z
	.object({
		statusCode: z.number().int().optional(),
		code: z.string().optional(),
		type: z.string().optional(),
		message: z.string().optional(),
		requestId: z.string().optional(),
		raw: z.object({ requestId: z.string().optional() }).optional(),
	})
	.passthrough();

export function parseStripeError(error: unknown): StripeErrorDetails {
	const parsed = stripeErrorSchema.safeParse(error);
	if (!parsed.success) {
		if (typeof error === "string") {
			return { message: error };
		}
		if (error instanceof Error) {
			return { message: error.message };
		}
		return { message: "Unknown Stripe error" };
	}

	const { statusCode, code, type, message, requestId, raw } = parsed.data;
	return {
		message: message ?? "Stripe request failed",
		statusCode,
		stripeCode: code,
		stripeType: type,
		requestId: requestId ?? raw?.requestId,
	};
}

export function isStripeNotFound(details: StripeErrorDetails): boolean {
	return (
		details.statusCode === 404 || details.stripeCode === "resource_missing"
	);
}

export function toStripeGatewayError(
	operation: string,
	details: StripeErrorDetails,
): StripeGatewayRequestFailedError {
	return new StripeGatewayRequestFailedError({
		operation,
		message: details.message,
		statusCode: details.statusCode,
		stripeCode: details.stripeCode,
		stripeType: details.stripeType,
		requestId: details.requestId,
	});
}

export type StripeLookupFailure =
	| { outcome: "not_found"; details: StripeErrorDetails }
	| {
			outcome: "error";
			details: StripeErrorDetails;
			error: StripeGatewayRequestFailedError;
	  };

export function resolveStripeLookupFailure(params: {
	operation: string;
	error: unknown;
}): StripeLookupFailure {
	const details = parseStripeError(params.error);
	if (isStripeNotFound(details)) {
		return {
			outcome: "not_found",
			details,
		};
	}

	return {
		outcome: "error",
		details,
		error: toStripeGatewayError(params.operation, details),
	};
}
