import { describe, expect, it, vi } from "vitest";
import type { ChatRepository } from "@/modules/chats/application/ports/chat-repository";
import type { Chat } from "@/modules/chats/domain";
import { asChatId, asUserId } from "@/modules/kernel/domain";
import { createGetChatMessages } from "@/modules/messages";
import type { Message } from "@/modules/messages/domain/message";

const buildChatRepository = (
	overrides: Partial<ChatRepository> = {},
): ChatRepository => ({
	save: vi.fn().mockResolvedValue(undefined),
	deleteById: vi.fn().mockResolvedValue(null),
	deleteAllByUserId: vi.fn().mockResolvedValue({ deletedCount: 0 }),
	getByUserId: vi.fn().mockResolvedValue({ chats: [], hasMore: false }),
	getById: vi.fn().mockResolvedValue(null),
	getByIdWithMessages: vi.fn().mockResolvedValue(null),
	getLatestForUser: vi.fn().mockResolvedValue(null),
	getLatestChatWithMessages: vi.fn().mockResolvedValue(null),
	...overrides,
});

const buildChat = (overrides: Partial<Chat> = {}): Chat => ({
	id: asChatId("chat-1"),
	userId: asUserId("user-1"),
	title: "Chat",
	createdAt: new Date("2024-01-01T00:00:00Z"),
	lastContext: null,
	messageSid: null,
	...overrides,
});

describe("createGetChatMessages", () => {
	it("returns messages from repository for chat owner", async () => {
		const chatId = asChatId("chat-1");
		const userId = asUserId("user-1");
		const messages: Message[] = [
			{
				id: "msg-1",
				chatId,
				role: "user",
				parts: [{ type: "text", text: "Hi" }],
				attachments: [],
				metadata: null,
				createdAt: new Date("2024-01-01T00:00:00Z"),
			},
		];
		const chatRepository = buildChatRepository({
			getByIdWithMessages: vi.fn().mockResolvedValue({
				chat: buildChat({ id: chatId, userId }),
				messages,
			}),
		});

		const getChatMessages = createGetChatMessages({ chatRepository });
		const since = new Date("2024-01-01T00:00:00Z");

		const result = await getChatMessages({
			chatId,
			userId,
			since,
		});

		expect(result.messages).toEqual(messages);
		expect(chatRepository.getByIdWithMessages).toHaveBeenCalledWith({
			chatId,
			since,
		});
	});

	it("passes since as undefined when not provided", async () => {
		const chatId = asChatId("chat-1");
		const userId = asUserId("user-1");
		const messages: Message[] = [
			{
				id: "msg-1",
				chatId,
				role: "user",
				parts: [{ type: "text", text: "Hello" }],
				attachments: [],
				metadata: null,
				createdAt: new Date("2024-01-01T00:00:00Z"),
			},
		];
		const chatRepository = buildChatRepository({
			getByIdWithMessages: vi.fn().mockResolvedValue({
				chat: buildChat({ id: chatId, userId }),
				messages,
			}),
		});

		const getChatMessages = createGetChatMessages({ chatRepository });

		const result = await getChatMessages({
			chatId,
			userId,
		});

		expect(result.messages).toEqual(messages);
		expect(chatRepository.getByIdWithMessages).toHaveBeenCalledWith({
			chatId,
			since: undefined,
		});
	});

	it("returns empty array when repository returns no messages", async () => {
		const chatId = asChatId("chat-1");
		const userId = asUserId("user-1");
		const chatRepository = buildChatRepository({
			getByIdWithMessages: vi.fn().mockResolvedValue({
				chat: buildChat({ id: chatId, userId }),
				messages: [],
			}),
		});

		const getChatMessages = createGetChatMessages({ chatRepository });

		const result = await getChatMessages({
			chatId,
			userId,
		});

		expect(result.messages).toEqual([]);
		expect(chatRepository.getByIdWithMessages).toHaveBeenCalledWith({
			chatId,
			since: undefined,
		});
	});

	it("throws not_found:chat when chat does not exist", async () => {
		const chatRepository = buildChatRepository({
			getByIdWithMessages: vi.fn().mockResolvedValue(null),
		});

		const getChatMessages = createGetChatMessages({ chatRepository });

		await expect(
			getChatMessages({
				chatId: asChatId("missing-chat"),
				userId: asUserId("user-1"),
			}),
		).rejects.toMatchObject({ code: "not_found:chat" });
	});

	it("throws forbidden:chat when user does not own the chat", async () => {
		const chatId = asChatId("chat-1");
		const chatRepository = buildChatRepository({
			getByIdWithMessages: vi.fn().mockResolvedValue({
				chat: buildChat({ id: chatId, userId: asUserId("owner") }),
				messages: [],
			}),
		});

		const getChatMessages = createGetChatMessages({ chatRepository });

		await expect(
			getChatMessages({
				chatId,
				userId: asUserId("intruder"),
			}),
		).rejects.toMatchObject({ code: "forbidden:chat" });
	});

	it("allows non-owner access when checkNonOwnerAuthorization returns true", async () => {
		const chatId = asChatId("chat-1");
		const messages: Message[] = [
			{
				id: "msg-1",
				chatId,
				role: "user",
				parts: [{ type: "text", text: "Hi" }],
				attachments: [],
				metadata: null,
				createdAt: new Date("2024-01-01T00:00:00Z"),
			},
		];
		const chatRepository = buildChatRepository({
			getByIdWithMessages: vi.fn().mockResolvedValue({
				chat: buildChat({ id: chatId, userId: asUserId("owner") }),
				messages,
			}),
		});
		const checkNonOwnerAuthorization = vi.fn().mockResolvedValue(true);

		const getChatMessages = createGetChatMessages({
			chatRepository,
			checkNonOwnerAuthorization,
		});

		const result = await getChatMessages({
			chatId,
			userId: asUserId("admin-user"),
		});

		expect(result.messages).toEqual(messages);
		expect(checkNonOwnerAuthorization).toHaveBeenCalledWith({
			userId: asUserId("admin-user"),
			chatId,
		});
	});

	it("denies non-owner access when checkNonOwnerAuthorization returns false", async () => {
		const chatId = asChatId("chat-1");
		const chatRepository = buildChatRepository({
			getByIdWithMessages: vi.fn().mockResolvedValue({
				chat: buildChat({ id: chatId, userId: asUserId("owner") }),
				messages: [],
			}),
		});
		const checkNonOwnerAuthorization = vi.fn().mockResolvedValue(false);

		const getChatMessages = createGetChatMessages({
			chatRepository,
			checkNonOwnerAuthorization,
		});

		await expect(
			getChatMessages({
				chatId,
				userId: asUserId("non-admin-intruder"),
			}),
		).rejects.toMatchObject({ code: "forbidden:chat" });
		expect(checkNonOwnerAuthorization).toHaveBeenCalledWith({
			userId: asUserId("non-admin-intruder"),
			chatId,
		});
	});

	it("does not call checkNonOwnerAuthorization when user is owner", async () => {
		const chatId = asChatId("chat-1");
		const userId = asUserId("user-1");
		const chatRepository = buildChatRepository({
			getByIdWithMessages: vi.fn().mockResolvedValue({
				chat: buildChat({ id: chatId, userId }),
				messages: [],
			}),
		});
		const checkNonOwnerAuthorization = vi.fn();

		const getChatMessages = createGetChatMessages({
			chatRepository,
			checkNonOwnerAuthorization,
		});

		await getChatMessages({ chatId, userId });

		expect(checkNonOwnerAuthorization).not.toHaveBeenCalled();
	});

	it("propagates error when repository throws", async () => {
		const chatId = asChatId("chat-1");
		const userId = asUserId("user-1");
		const repositoryError = new Error("Database connection failed");
		const chatRepository = buildChatRepository({
			getByIdWithMessages: vi.fn().mockRejectedValue(repositoryError),
		});

		const getChatMessages = createGetChatMessages({ chatRepository });

		await expect(getChatMessages({ chatId, userId })).rejects.toThrow(
			repositoryError,
		);
		expect(chatRepository.getByIdWithMessages).toHaveBeenCalledWith({
			chatId,
			since: undefined,
		});
	});
});
