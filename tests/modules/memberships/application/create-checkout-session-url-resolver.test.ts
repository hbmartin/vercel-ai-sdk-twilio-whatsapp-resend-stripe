import { describe, expect, it } from "vitest";
import {
	deriveCheckoutUrls,
	resolveCheckoutUrl,
} from "@/modules/memberships/application/use-cases/create-checkout-session-url-resolver";
import {
	asInviteToken,
	asStripeCheckoutSessionId,
	StripeCheckoutSessionUrlMissingError,
} from "@/modules/memberships/domain";

describe("create checkout session url resolver", () => {
	it("derives success and cancel URLs", () => {
		const urls = deriveCheckoutUrls({
			baseUrl: "https://example.com",
			inviteToken: asInviteToken(`token_${"a".repeat(32)}`),
		});

		expect(urls).toEqual({
			successUrl:
				"https://example.com/welcome?session_id={CHECKOUT_SESSION_ID}",
			cancelUrl: `https://example.com/invite/token_${"a".repeat(32)}`,
		});
	});

	it("throws when checkout session URL is missing", () => {
		expect(() =>
			resolveCheckoutUrl({
				sessionId: asStripeCheckoutSessionId("cs_test_missing"),
				url: null,
			}),
		).toThrowError(StripeCheckoutSessionUrlMissingError);
	});

	it("returns checkout URL when present", () => {
		expect(
			resolveCheckoutUrl({
				sessionId: asStripeCheckoutSessionId("cs_test_ok"),
				url: "https://checkout.stripe.com/c/test",
			}),
		).toBe("https://checkout.stripe.com/c/test");
	});
});
