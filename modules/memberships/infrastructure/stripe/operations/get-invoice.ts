import type { StripeGateway } from "../../../application/ports/stripe-gateway";
import { resolveStripeLookupFailure } from "../errors/stripe-error-bridge";
import { mapStripeInvoiceStatus } from "../stripe-subscription-mapper";
import {
	getDurationMs,
	logLookupFailed,
	logLookupNotFound,
	logLookupSucceededWithDuration,
} from "../telemetry/stripe-telemetry";
import type { StripeOperationContext } from "./stripe-operation-context";

export function createGetInvoiceOperation(
	dependencies: StripeOperationContext,
): StripeGateway["getInvoice"] {
	const { stripe, logger, clock } = dependencies;

	return async (invoiceId: string) => {
		const startTimeMs = clock.now().getTime();
		logger.info({
			event: "memberships.stripe_gateway.get_invoice_started",
			details: { invoiceId },
		});

		try {
			const invoice = await stripe.invoices.retrieve(invoiceId);
			const result = {
				id: invoice.id,
				hostedInvoiceUrl: invoice.hosted_invoice_url ?? null,
				invoicePdf: invoice.invoice_pdf ?? null,
				status: mapStripeInvoiceStatus(invoice.status),
			};

			logLookupSucceededWithDuration({
				clock,
				startTimeMs,
				logger,
				event: "memberships.stripe_gateway.get_invoice_succeeded",
				identifierKey: "invoiceId",
				identifierValue: invoiceId,
				status: result.status,
			});
			return result;
		} catch (error) {
			const failure = resolveStripeLookupFailure({
				operation: "invoices.retrieve",
				error,
			});
			if (failure.outcome === "not_found") {
				logLookupNotFound({
					logger,
					event: "memberships.stripe_gateway.invoice_not_found",
					identifierKey: "invoiceId",
					identifierValue: invoiceId,
					durationMs: getDurationMs(clock, startTimeMs),
				});
				return null;
			}

			logLookupFailed({
				logger,
				event: "memberships.stripe_gateway.get_invoice_failed",
				identifierKey: "invoiceId",
				identifierValue: invoiceId,
				errorDetails: failure.details,
				durationMs: getDurationMs(clock, startTimeMs),
			});
			throw failure.error;
		}
	};
}
