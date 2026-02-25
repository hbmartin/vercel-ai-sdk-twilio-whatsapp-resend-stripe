import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	cookieStore: {
		set: vi.fn(),
	},
	cookies: vi.fn(),
	isDevelopmentEnvironment: false,
}));

vi.mock("next/headers", () => ({
	cookies: mocks.cookies,
}));

vi.mock("@/modules/kernel/config/environment", () => ({
	get isDevelopmentEnvironment() {
		return mocks.isDevelopmentEnvironment;
	},
}));

describe("setAdminLastPage", () => {
	beforeEach(() => {
		vi.resetModules();
		vi.clearAllMocks();
		mocks.cookies.mockResolvedValue(mocks.cookieStore);
		mocks.isDevelopmentEnvironment = false;
	});

	it("sets hardened cookie for valid admin path in production", async () => {
		const { setAdminLastPage } = await import(
			"@/app/admin/actions/set-last-page"
		);

		await setAdminLastPage("/admin/messages");

		expect(mocks.cookieStore.set).toHaveBeenCalledWith(
			"__Host-admin-last-page",
			"/admin/messages",
			expect.objectContaining({
				path: "/",
				maxAge: 60 * 60 * 24 * 30,
				sameSite: "lax",
				httpOnly: true,
				secure: true,
			}),
		);
	});

	it("uses hardened cookie name in development", async () => {
		mocks.isDevelopmentEnvironment = true;
		const { setAdminLastPage } = await import(
			"@/app/admin/actions/set-last-page"
		);

		await setAdminLastPage("/admin/messages");

		expect(mocks.cookieStore.set).toHaveBeenCalledWith(
			"__Host-admin-last-page",
			"/admin/messages",
			expect.objectContaining({
				secure: false,
			}),
		);
	});

	it("does not set cookie for invalid path", async () => {
		const { setAdminLastPage } = await import(
			"@/app/admin/actions/set-last-page"
		);

		await setAdminLastPage("/admin/unknown");

		expect(mocks.cookieStore.set).not.toHaveBeenCalled();
	});
});
