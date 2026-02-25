import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	auth: vi.fn(),
	assertPermission: vi.fn(),
	getAdminChatMessages: vi.fn(),
	convertToUIMessages: vi.fn(),
}));

vi.mock("@/app/(auth)/auth", () => ({
	auth: mocks.auth,
}));

vi.mock("@/app/composition/admin", () => ({
	getAdminUseCases: () => ({
		assertPermission: mocks.assertPermission,
		getAdminChatMessages: mocks.getAdminChatMessages,
	}),
}));

vi.mock("@/modules/chats", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@/modules/chats")>();
	return {
		...actual,
		convertToUIMessages: mocks.convertToUIMessages,
	};
});

import { GET } from "@/app/api/admin/messages/[chatId]/stream/route";

function createContext(chatId: string): {
	params: Promise<{ chatId: string }>;
} {
	return { params: Promise.resolve({ chatId }) };
}

describe("GET /api/admin/messages/[chatId]/stream", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mocks.auth.mockResolvedValue({
			user: {
				id: "admin-1",
			},
		});
		mocks.assertPermission.mockResolvedValue(undefined);
		mocks.getAdminChatMessages.mockResolvedValue({
			messages: [],
		});
		mocks.convertToUIMessages.mockReturnValue([]);
	});

	afterEach(async () => {
		vi.useRealTimers();
	});

	it("returns 403 for mismatched origin", async () => {
		const response = await GET(
			new Request("https://example.com/api/admin/messages/chat-1/stream", {
				headers: {
					origin: "https://attacker.example",
					referer: "https://attacker.example/admin/messages",
				},
			}),
			createContext("chat-1"),
		);

		expect(response.status).toBe(403);
		expect(mocks.assertPermission).not.toHaveBeenCalled();
	});

	it("returns 400 for empty chat id before stream opens", async () => {
		const response = await GET(
			new Request("https://example.com/api/admin/messages//stream", {
				headers: {
					origin: "https://example.com",
					referer: "https://example.com/admin/messages/",
				},
			}),
			createContext(""),
		);

		expect(response.status).toBe(400);
		expect(mocks.assertPermission).not.toHaveBeenCalled();
		expect(mocks.getAdminChatMessages).not.toHaveBeenCalled();
	});

	it("returns stream with hardened cache headers", async () => {
		const response = await GET(
			new Request("https://example.com/api/admin/messages/chat-1/stream", {
				headers: {
					origin: "https://example.com",
					referer: "https://example.com/admin/messages/chat-1",
				},
			}),
			createContext("chat-1"),
		);

		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toBe("text/event-stream");
		expect(response.headers.get("Cache-Control")).toBe(
			"no-store, no-cache, must-revalidate, private",
		);
		expect(response.headers.get("Pragma")).toBe("no-cache");
		expect(response.headers.get("Expires")).toBe("0");
		expect(response.headers.get("X-Accel-Buffering")).toBe("no");

		await response.body?.cancel();
	});

	it("registers and removes abort listener for stream lifecycle", async () => {
		const request = new Request(
			"https://example.com/api/admin/messages/chat-1/stream",
			{
				headers: {
					origin: "https://example.com",
					referer: "https://example.com/admin/messages/chat-1",
				},
			},
		);
		const addEventListenerSpy = vi.spyOn(request.signal, "addEventListener");
		const removeEventListenerSpy = vi.spyOn(
			request.signal,
			"removeEventListener",
		);

		const response = await GET(request, createContext("chat-1"));

		expect(addEventListenerSpy).toHaveBeenCalledWith(
			"abort",
			expect.any(Function),
			{ once: true },
		);

		await response.body?.cancel();
		expect(removeEventListenerSpy).toHaveBeenCalledWith(
			"abort",
			expect.any(Function),
		);
	});
});
