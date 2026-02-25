import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("modules/email/config/server", () => {
	beforeEach(() => {
		vi.resetModules();
	});

	afterEach(() => {
		vi.unstubAllEnvs();
		delete process.env["NODE_ENV"];
		delete process.env["BRAND_IMAGE_URL"];
	});

	it("allows non-https BRAND_IMAGE_URL outside production", async () => {
		process.env["NODE_ENV"] = "test";
		process.env["BRAND_IMAGE_URL"] = "http://localhost/logo.png";

		const { getBrandImageUrl } = await import("@/modules/email/config/server");

		expect(getBrandImageUrl()).toBe("http://localhost/logo.png");
	});

	it("rejects non-https BRAND_IMAGE_URL in production on first access", async () => {
		process.env["NODE_ENV"] = "production";
		process.env["BRAND_IMAGE_URL"] = "http://example.com/logo.png";

		const { getBrandImageUrl } = await import("@/modules/email/config/server");
		expect(() => getBrandImageUrl()).toThrow(
			"BRAND_IMAGE_URL must use https:// in production.",
		);
	});

	it("accepts https BRAND_IMAGE_URL in production", async () => {
		process.env["NODE_ENV"] = "production";
		process.env["BRAND_IMAGE_URL"] = "https://example.com/logo.png";

		const { getBrandImageUrl } = await import("@/modules/email/config/server");

		expect(getBrandImageUrl()).toBe("https://example.com/logo.png");
	});
});
