import { describe, expect, it, vi } from "vitest";

vi.mock("@/modules/branding/config/shared", () => ({
	brandHomepageUrl: null,
	brandName: "COOLHAUS",
}));

vi.mock("@/app/welcome/welcome-client", () => ({
	WelcomeClient: () => null,
}));

import { metadata } from "@/app/welcome/page";

describe("WelcomePage metadata", () => {
	it("sets a branded page title", () => {
		expect(metadata.title).toBe("Welcome | COOLHAUS");
	});
});
