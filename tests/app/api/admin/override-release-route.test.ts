import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	auth: vi.fn(),
	getAdminUseCases: vi.fn(),
	assertPermission: vi.fn(),
	releaseAdminOverride: vi.fn(),
}));

vi.mock("@/app/(auth)/auth", () => ({
	auth: mocks.auth,
}));

vi.mock("@/app/composition/admin", () => ({
	getAdminUseCases: mocks.getAdminUseCases,
}));

describe("POST /api/admin/override/release", () => {
	beforeEach(() => {
		vi.resetModules();
		vi.clearAllMocks();

		mocks.auth.mockResolvedValue({
			user: {
				id: "user-123",
			},
		});
		mocks.assertPermission.mockResolvedValue(undefined);
		mocks.releaseAdminOverride.mockResolvedValue(undefined);
		mocks.getAdminUseCases.mockReturnValue({
			assertPermission: mocks.assertPermission,
			releaseAdminOverride: mocks.releaseAdminOverride,
		});
	});

	it("releases override for authenticated same-origin beacon requests", async () => {
		const { POST } = await import("@/app/api/admin/override/release/route");
		const response = await POST(
			new Request("https://example.com/api/admin/override/release", {
				method: "POST",
				headers: {
					origin: "https://example.com",
					referer: "https://example.com/admin/messages",
					"sec-fetch-site": "same-origin",
					"sec-fetch-mode": "no-cors",
					"sec-fetch-dest": "empty",
					"content-type": "application/json",
				},
				body: JSON.stringify({
					chatId: "chat-123",
				}),
			}),
		);

		expect(response.status).toBe(204);
		expect(mocks.assertPermission).toHaveBeenCalledOnce();
		expect(mocks.releaseAdminOverride).toHaveBeenCalledWith({
			adminId: "user-123",
			chatId: "chat-123",
		});
	});

	it("returns 403 when fetch metadata headers are missing", async () => {
		const { POST } = await import("@/app/api/admin/override/release/route");
		const response = await POST(
			new Request("https://example.com/api/admin/override/release", {
				method: "POST",
				headers: {
					origin: "https://example.com",
					referer: "https://example.com/admin/messages",
					"content-type": "application/json",
				},
				body: JSON.stringify({
					chatId: "chat-123",
				}),
			}),
		);

		expect(response.status).toBe(403);
		expect(mocks.releaseAdminOverride).not.toHaveBeenCalled();
	});

	it("returns 403 when origin does not match request origin", async () => {
		const { POST } = await import("@/app/api/admin/override/release/route");
		const response = await POST(
			new Request("https://example.com/api/admin/override/release", {
				method: "POST",
				headers: {
					origin: "https://attacker.example",
					referer: "https://attacker.example/dashboard",
					"sec-fetch-site": "same-origin",
					"sec-fetch-mode": "no-cors",
					"sec-fetch-dest": "empty",
					"content-type": "application/json",
				},
				body: JSON.stringify({
					chatId: "chat-123",
				}),
			}),
		);

		expect(response.status).toBe(403);
		expect(mocks.releaseAdminOverride).not.toHaveBeenCalled();
	});
});
