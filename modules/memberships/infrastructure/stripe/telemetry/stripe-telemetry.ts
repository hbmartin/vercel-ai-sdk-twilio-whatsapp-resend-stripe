import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { Logger } from "@/modules/kernel/observability";
import type { StripeErrorDetails } from "../errors/stripe-error-bridge";

export function getDurationMs(clock: Clock, startTimeMs: number): number {
	return clock.now().getTime() - startTimeMs;
}

export function logLookupSucceeded(params: {
	logger: Logger;
	event: string;
	identifierKey: string;
	identifierValue: string;
	status: string;
	durationMs: number;
}): void {
	params.logger.info({
		event: params.event,
		details: {
			[params.identifierKey]: params.identifierValue,
			status: params.status,
			durationMs: params.durationMs,
		},
	});
}

export function logLookupSucceededWithDuration(params: {
	clock: Clock;
	startTimeMs: number;
	logger: Logger;
	event: string;
	identifierKey: string;
	identifierValue: string;
	status: string;
}): void {
	logLookupSucceeded({
		logger: params.logger,
		event: params.event,
		identifierKey: params.identifierKey,
		identifierValue: params.identifierValue,
		status: params.status,
		durationMs: getDurationMs(params.clock, params.startTimeMs),
	});
}

export function logLookupFailed(params: {
	logger: Logger;
	event: string;
	identifierKey: string;
	identifierValue: string;
	errorDetails: StripeErrorDetails;
	durationMs: number;
}): void {
	params.logger.error({
		event: params.event,
		error: params.errorDetails.message,
		details: {
			[params.identifierKey]: params.identifierValue,
			statusCode: params.errorDetails.statusCode,
			stripeCode: params.errorDetails.stripeCode,
			requestId: params.errorDetails.requestId,
			durationMs: params.durationMs,
		},
	});
}

export function logLookupNotFound(params: {
	logger: Logger;
	event: string;
	identifierKey: string;
	identifierValue: string;
	durationMs: number;
}): void {
	params.logger.info({
		event: params.event,
		details: {
			[params.identifierKey]: params.identifierValue,
			durationMs: params.durationMs,
		},
	});
}
