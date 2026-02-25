import { describe, expect, it } from "vitest";
import {
	isStripeNotFound,
	parseStripeError,
	toStripeGatewayError,
} from "@/modules/memberships/infrastructure/stripe/stripe-error-details";

describe("stripe error details", () => {
	it("parses structured Stripe error fields", () => {
		const parsed = parseStripeError({
			statusCode: 402,
			code: "card_declined",
			type: "card_error",
			message: "Card was declined",
			raw: { requestId: "req_123" },
		});

		expect(parsed).toEqual({
			message: "Card was declined",
			statusCode: 402,
			stripeCode: "card_declined",
			stripeType: "card_error",
			requestId: "req_123",
		});
	});

	it("falls back to Error and string messages", () => {
		expect(parseStripeError(new Error("boom"))).toEqual({
			message: "boom",
		});
		expect(parseStripeError("raw stripe error")).toEqual({
			message: "raw stripe error",
		});
		expect(parseStripeError({ unknown: true })).toEqual({
			message: "Stripe request failed",
			statusCode: undefined,
			stripeCode: undefined,
			stripeType: undefined,
			requestId: undefined,
		});
	});

	it("identifies not-found Stripe failures", () => {
		expect(isStripeNotFound({ message: "missing", statusCode: 404 })).toBe(
			true,
		);
		expect(
			isStripeNotFound({ message: "missing", stripeCode: "resource_missing" }),
		).toBe(true);
		expect(isStripeNotFound({ message: "other", statusCode: 500 })).toBe(false);
	});

	it("maps parsed error details into domain error", () => {
		const error = toStripeGatewayError("subscriptions.retrieve", {
			message: "Upstream timeout",
			statusCode: 504,
			stripeCode: "api_connection_error",
			stripeType: "api_error",
			requestId: "req_abc",
		});

		expect(error.name).toBe("StripeGatewayRequestFailedError");
		expect(error.code).toBe("server_error:stripe_gateway_request_failed");
		expect(error.message).toBe(
			"Stripe request failed during subscriptions.retrieve.",
		);
		expect(error.details).toEqual({
			operation: "subscriptions.retrieve",
			statusCode: 504,
			stripeCode: "api_connection_error",
			stripeType: "api_error",
			requestId: "req_abc",
		});
	});
});
