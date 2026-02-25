import { describe, expect, it } from "vitest";
import { validateExternalRedirectDestination } from "@/modules/kernel/config/redirect-policy";

describe("redirect policy", () => {
	it("accepts https redirect destinations on allowlisted hosts", () => {
		const result = validateExternalRedirectDestination({
			destinationUrl: "https://checkout.stripe.com/c/pay_123",
		});

		expect(result).toEqual({
			ok: true,
			url: "https://checkout.stripe.com/c/pay_123",
		});
	});

	it("rejects non-https destinations", () => {
		const result = validateExternalRedirectDestination({
			destinationUrl: "http://checkout.stripe.com/c/pay_123",
		});

		expect(result).toEqual({
			ok: false,
			reason: "untrusted_destination",
		});
	});

	it("rejects destinations on non-allowlisted hosts", () => {
		const result = validateExternalRedirectDestination({
			destinationUrl: "https://evil.example/c/pay_123",
		});

		expect(result).toEqual({
			ok: false,
			reason: "untrusted_destination",
		});
	});

	it("rejects malformed destination URLs", () => {
		const result = validateExternalRedirectDestination({
			destinationUrl: "/relative/path",
		});

		expect(result).toEqual({
			ok: false,
			reason: "untrusted_destination",
		});
	});
});
