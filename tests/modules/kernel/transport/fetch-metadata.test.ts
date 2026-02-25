import { describe, expect, it } from "vitest";
import {
	assertFetchMetadata,
	sendBeaconSameOriginPolicy,
} from "@/modules/kernel/transport/fetch-metadata";

describe("fetch metadata validation", () => {
	it("accepts same-origin beacon requests", () => {
		const request = new Request(
			"https://example.com/api/admin/override/release",
			{
				method: "POST",
				headers: {
					"sec-fetch-site": "same-origin",
					"sec-fetch-mode": "no-cors",
					"sec-fetch-dest": "empty",
				},
			},
		);

		expect(() =>
			assertFetchMetadata({
				request,
				policy: sendBeaconSameOriginPolicy,
			}),
		).not.toThrow();
	});

	it("rejects cross-site requests", () => {
		const request = new Request(
			"https://example.com/api/admin/override/release",
			{
				method: "POST",
				headers: {
					"sec-fetch-site": "cross-site",
					"sec-fetch-mode": "no-cors",
					"sec-fetch-dest": "empty",
				},
			},
		);

		expect(() =>
			assertFetchMetadata({
				request,
				policy: sendBeaconSameOriginPolicy,
			}),
		).toThrow("CSRF validation failed.");
	});
});
