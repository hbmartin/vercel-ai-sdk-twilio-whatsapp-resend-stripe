import { describe, expect, it, vi } from "vitest";
import {
	createDeleteChatHistory,
	createListChatHistory,
	createSaveChatMessages,
} from "@/modules/chats";
import type { ChatRepository } from "@/modules/chats/application/ports/chat-repository";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { asChatId, asUserId } from "@/modules/kernel/domain";
import type { MessageRepository } from "@/modules/messages/application/ports/message-repository";
import { MESSAGE_SOURCE_VALUES } from "@/modules/messages/domain";

const fixedNow = new Date("2024-01-01T00:00:00.000Z");

const clock: Clock = {
	now: () => fixedNow,
};

const buildChatRepository = (
	overrides: Partial<ChatRepository> = {},
): ChatRepository => ({
	save: vi.fn().mockImplementation((input) =>
		Promise.resolve({
			...input,
			lastContext: null,
		}),
	),
	deleteById: vi.fn().mockResolvedValue(null),
	deleteAllByUserId: vi.fn().mockResolvedValue({ deletedCount: 0 }),
	getByUserId: vi.fn().mockResolvedValue({ chats: [], hasMore: false }),
	getById: vi.fn().mockResolvedValue(null),
	getByIdWithMessages: vi.fn().mockResolvedValue(null),
	getLatestForUser: vi.fn().mockResolvedValue(null),
	getLatestChatWithMessages: vi.fn().mockResolvedValue(null),
	...overrides,
});

const buildMessageRepository = (
	overrides: Partial<MessageRepository> = {},
): MessageRepository => ({
	save: vi.fn().mockResolvedValue(undefined),
	getByChatId: vi.fn().mockResolvedValue([]),
	getById: vi.fn().mockResolvedValue(null),
	updateMetadata: vi.fn().mockResolvedValue(undefined),
	getUserMessageCount: vi.fn().mockResolvedValue(0),
	getUserMessageCountWithChatMessages: vi.fn().mockResolvedValue({
		messageCount: 0,
		messages: [],
	}),
	getFailedOutboundMessages: vi.fn().mockResolvedValue([]),
	getLatestInboundWaIdByChatId: vi.fn().mockResolvedValue(undefined),
	...overrides,
});

describe("chat use cases", () => {
	it("saves chat messages with consistent timestamps", async () => {
		const messageRepository = buildMessageRepository();
		const saveChatMessages = createSaveChatMessages({
			messageRepository,
			clock,
		});

		await saveChatMessages({
			chatId: asChatId("chat-save"),
			messages: [
				{ id: "msg-1", role: "user", parts: [{ type: "text", text: "A" }] },
				{
					id: "msg-2",
					role: "assistant",
					parts: [{ type: "text", text: "B" }],
					attachments: [{ name: "file" }],
				},
			],
		});

		expect(messageRepository.save).toHaveBeenCalledWith({
			messages: [
				{
					id: "msg-1",
					chatId: asChatId("chat-save"),
					role: "user",
					source: MESSAGE_SOURCE_VALUES.ai,
					parts: [{ type: "text", text: "A" }],
					attachments: [],
					metadata: null,
					createdAt: fixedNow,
				},
				{
					id: "msg-2",
					chatId: asChatId("chat-save"),
					role: "assistant",
					source: MESSAGE_SOURCE_VALUES.ai,
					parts: [{ type: "text", text: "B" }],
					attachments: [{ name: "file" }],
					metadata: null,
					createdAt: fixedNow,
				},
			],
		});
	});

	it("lists chat history with null cursors", async () => {
		const chatRepository = buildChatRepository({
			getByUserId: vi.fn().mockResolvedValue({ chats: [], hasMore: false }),
		});
		const listChatHistory = createListChatHistory({ chatRepository });

		await listChatHistory({
			userId: asUserId("user-history"),
			limit: 20,
		});

		expect(chatRepository.getByUserId).toHaveBeenCalledWith({
			userId: asUserId("user-history"),
			limit: 20,
			startingAfter: null,
			endingBefore: null,
		});
	});

	it("deletes chat history for a user", async () => {
		const chatRepository = buildChatRepository({
			deleteAllByUserId: vi.fn().mockResolvedValue({ deletedCount: 3 }),
		});
		const deleteChatHistory = createDeleteChatHistory({ chatRepository });

		const result = await deleteChatHistory({
			userId: asUserId("user-delete"),
		});

		expect(result.deletedCount).toBe(3);
	});
});
