import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("modules/branding/config/shared", () => {
	beforeEach(() => {
		vi.resetModules();
	});

	afterEach(() => {
		vi.unstubAllEnvs();
		delete process.env["NODE_ENV"];
		delete process.env["NEXT_PUBLIC_BRAND_HOMEPAGE_URL"];
	});

	it("returns brand homepage URL when https in production", async () => {
		process.env["NODE_ENV"] = "production";
		process.env["NEXT_PUBLIC_BRAND_HOMEPAGE_URL"] = "https://example.com";

		const { brandHomepageUrl } = await import(
			"@/modules/branding/config/shared"
		);

		expect(brandHomepageUrl).toBe("https://example.com");
	});

	it("omits brand homepage URL when non-https in production", async () => {
		process.env["NODE_ENV"] = "production";
		process.env["NEXT_PUBLIC_BRAND_HOMEPAGE_URL"] = "http://example.com";

		const { brandHomepageUrl } = await import(
			"@/modules/branding/config/shared"
		);

		expect(brandHomepageUrl).toBeUndefined();
	});
});
