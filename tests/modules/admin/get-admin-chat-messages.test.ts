import { describe, expect, it, vi } from "vitest";
import { createGetAdminChatMessages, PERMISSION_KEYS } from "@/modules/admin";
import type { ChatRepository } from "@/modules/chats/application/ports/chat-repository";
import type { Chat } from "@/modules/chats/domain/chat";
import { isAppError } from "@/modules/kernel/domain/errors";
import { asChatId, asUserId } from "@/modules/kernel/domain/ids";
import type { Message } from "@/modules/messages/domain/message";

const buildChatRepository = (
	overrides: Partial<ChatRepository> = {},
): ChatRepository => ({
	save: vi.fn(),
	deleteById: vi.fn(),
	deleteAllByUserId: vi.fn(),
	getByUserId: vi.fn(),
	getById: vi.fn(),
	getByIdWithMessages: vi.fn(),
	getLatestForUser: vi.fn(),
	getLatestChatWithMessages: vi.fn(),
	...overrides,
});

const actorUserId = asUserId("admin-1");

describe("createGetAdminChatMessages", () => {
	it("returns messages when chat exists", async () => {
		const chat: Chat = {
			id: asChatId("chat-1"),
			createdAt: new Date("2024-01-01T00:00:00Z"),
			title: "Test Chat",
			userId: asUserId("user-1"),
			lastContext: null,
			messageSid: null,
		};
		const messages: Message[] = [
			{
				id: "msg-1",
				chatId: chat.id,
				role: "user",
				parts: [{ type: "text", text: "Hello" }],
				attachments: [],
				metadata: null,
				createdAt: new Date("2024-01-01T00:00:00Z"),
			},
		];
		const since = new Date("2024-01-01T00:00:00Z");
		const chatRepository = buildChatRepository({
			getByIdWithMessages: vi.fn().mockResolvedValue({
				chat,
				messages,
			}),
		});
		const assertPermission = vi.fn().mockResolvedValue(undefined);

		const getAdminChatMessages = createGetAdminChatMessages({
			chatRepository,
			assertPermission,
		});

		const result = await getAdminChatMessages({
			actorUserId,
			chatId: chat.id,
			since,
		});

		expect(assertPermission).toHaveBeenCalledWith({
			actorUserId,
			permissionKey: PERMISSION_KEYS.MESSAGES_READ,
		});
		expect(result.messages).toEqual(messages);
		expect(chatRepository.getByIdWithMessages).toHaveBeenCalledWith({
			chatId: chat.id,
			since,
		});
	});

	it("throws not_found:chat when chat is missing", async () => {
		const chatRepository = buildChatRepository({
			getByIdWithMessages: vi.fn().mockResolvedValue(null),
		});
		const getAdminChatMessages = createGetAdminChatMessages({
			chatRepository,
			assertPermission: vi.fn().mockResolvedValue(undefined),
		});

		try {
			await getAdminChatMessages({
				actorUserId,
				chatId: asChatId("chat-missing"),
			});
			throw new Error("Expected error");
		} catch (error) {
			expect(isAppError(error)).toBe(true);
			if (isAppError(error)) {
				expect(error.code).toBe("not_found:chat");
			}
		}
	});

	it("throws PermissionDeniedError when actor lacks permission", async () => {
		const permissionError = Object.assign(new Error("Permission denied."), {
			code: "forbidden:api",
			category: "forbidden",
		});
		const chatRepository = buildChatRepository();
		const assertPermission = vi.fn().mockRejectedValue(permissionError);
		const getAdminChatMessages = createGetAdminChatMessages({
			chatRepository,
			assertPermission,
		});

		await expect(
			getAdminChatMessages({
				actorUserId,
				chatId: asChatId("chat-1"),
			}),
		).rejects.toMatchObject({ code: "forbidden:api" });

		expect(assertPermission).toHaveBeenCalledWith({
			actorUserId,
			permissionKey: PERMISSION_KEYS.MESSAGES_READ,
		});
		expect(chatRepository.getByIdWithMessages).not.toHaveBeenCalled();
	});
});
