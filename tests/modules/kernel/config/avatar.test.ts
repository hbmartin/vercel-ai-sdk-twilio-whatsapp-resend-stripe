import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("modules/kernel/config/avatar", () => {
	beforeEach(() => {
		vi.resetModules();
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("returns AVATAR_NAME when configured", async () => {
		process.env["AVATAR_NAME"] = "Fred";

		const { getAvatarName } = await import("@/modules/kernel/config/avatar");

		expect(getAvatarName()).toBe("Fred");
	});
});
