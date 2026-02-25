import { beforeEach, describe, expect, it, vi } from "vitest";
import { getChatMessages } from "@/app/admin/actions/chat";
import { PERMISSION_KEYS } from "@/modules/admin/domain";
import { asChatId } from "@/modules/kernel/domain";

const mocks = vi.hoisted(() => ({
	getChatMessages: vi.fn(),
	auth: vi.fn(),
	assertPermission: vi.fn(),
	cookies: vi.fn(),
}));

vi.mock("next/headers", () => ({
	cookies: mocks.cookies,
}));

vi.mock("@/app/(auth)/auth", () => ({
	auth: mocks.auth,
}));

vi.mock("@/app/composition/admin", () => ({
	getAdminUseCases: () => ({
		assertPermission: mocks.assertPermission,
	}),
}));

vi.mock("@/app/composition/messages", () => ({
	getMessageUseCases: () => ({
		getChatMessages: mocks.getChatMessages,
	}),
}));

beforeEach(() => {
	mocks.getChatMessages.mockReset();
	mocks.auth.mockReset();
	mocks.assertPermission.mockReset();

	mocks.auth.mockResolvedValue({
		user: { id: "user-1", email: "user@example.com" },
	});
	mocks.assertPermission.mockResolvedValue(undefined);
});

describe("getChatMessages", () => {
	it("returns converted messages for authorized requests", async () => {
		const createdAt = new Date("2024-01-01T00:00:00.000Z");
		mocks.getChatMessages.mockResolvedValue({
			messages: [
				{
					id: "msg-1",
					chatId: asChatId("chat-1"),
					role: "user",
					parts: [{ type: "text", text: "Hello" }],
					attachments: [],
					metadata: null,
					createdAt,
				},
			],
		});

		const result = await getChatMessages({ chatId: "chat-1" });

		expect(result).toEqual({
			success: true,
			messages: [
				{
					id: "msg-1",
					role: "user",
					parts: [{ type: "text", text: "Hello" }],
					metadata: { createdAt: createdAt.toISOString() },
				},
			],
		});
		expect(mocks.getChatMessages).toHaveBeenCalledWith({
			chatId: asChatId("chat-1"),
			userId: "user-1",
		});
		expect(mocks.assertPermission).toHaveBeenCalledWith(
			expect.objectContaining({
				permissionKey: PERMISSION_KEYS.MESSAGES_READ,
			}),
		);
	});
});
