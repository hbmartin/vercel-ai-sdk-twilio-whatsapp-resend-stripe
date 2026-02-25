import { describe, expect, it, vi } from "vitest";
import type { Chat, ChatRepository } from "@/modules/chats";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import type { TransactionRunner } from "@/modules/kernel/application/ports/transaction-runner";
import {
	asChatId,
	asMessageId,
	asMessageSid,
	asUserId,
} from "@/modules/kernel/domain";
import type { Message, MessageRepository } from "@/modules/messages";
import type { WhatsAppLogger } from "@/modules/whatsapp";
import { saveInboundToMessageAndGetHistory } from "@/modules/whatsapp/application/use-cases/whatsapp-webhook/build-chat-state";
import type { WhatsAppTransactionContext } from "@/modules/whatsapp/application/use-cases/whatsapp-webhook/types";
import type { InboundMessage } from "@/modules/whatsapp/domain";
import { toWhatsAppNumber } from "@/modules/whatsapp/domain";

const buildClock = (date = new Date("2024-03-01T12:00:00Z")): Clock => ({
	now: () => date,
});

const buildIdGenerator = (): IdGenerator => {
	let counter = 0;
	return {
		generate: () => {
			counter += 1;
			return `generated-id-${counter}`;
		},
	};
};

const buildLogger = (): WhatsAppLogger => ({
	log: vi.fn(),
});

const buildChatRepository = (
	overrides: Partial<ChatRepository> = {},
): ChatRepository =>
	({
		saveOrGetExisting: vi.fn().mockResolvedValue({
			chat: {
				id: asChatId("chat-123"),
				userId: asUserId("user-123"),
				title: "WhatsApp Test User",
				createdAt: new Date("2024-03-01T12:00:00Z"),
			} as Chat,
			status: "existing",
		}),
		getByIdWithMessages: vi.fn().mockResolvedValue({
			messages: [
				{
					id: "existing-msg-1",
					chatId: asChatId("chat-123"),
					role: "user",
					source: "whatsapp",
					parts: [{ type: "text", text: "Previous message" }],
					attachments: [],
					metadata: {},
					createdAt: new Date("2024-03-01T11:00:00Z"),
				},
			] as Message[],
		}),
		...overrides,
	}) as unknown as ChatRepository;

const buildMessageRepository = (
	overrides: Partial<MessageRepository> = {},
): MessageRepository =>
	({
		save: vi.fn().mockResolvedValue(undefined),
		appendParts: vi.fn().mockResolvedValue(undefined),
		...overrides,
	}) as unknown as MessageRepository;

const buildTransactionRunner = (
	chatRepository: ChatRepository,
	messageRepository: MessageRepository,
): TransactionRunner<WhatsAppTransactionContext> => ({
	run: async <T>(
		fn: (ctx: WhatsAppTransactionContext) => Promise<T>,
	): Promise<T> => {
		return fn({ chatRepository, messageRepository });
	},
});

const buildInboundMessage = (
	overrides: Partial<InboundMessage> = {},
): InboundMessage => ({
	messageSid: asMessageSid("SM00000000000000000000000000000123"),
	fromNumber: toWhatsAppNumber("+15559876543"),
	toNumber: toWhatsAppNumber("+15551234567"),
	body: "Hello from user",
	profileName: "Test User",
	waId: undefined,
	numMedia: 0,
	attachments: [],
	...overrides,
});

describe("saveInboundToMessageAndGetHistory", () => {
	describe("new message flow (dbMessageId undefined)", () => {
		it("saves new message when dbMessageId is undefined", async () => {
			const messageRepository = buildMessageRepository();
			const chatRepository = buildChatRepository({
				saveOrGetExisting: vi.fn().mockResolvedValue({
					chat: { id: asChatId("chat-123") },
					status: "created",
				}),
			});

			const result = await saveInboundToMessageAndGetHistory({
				transactionRunner: buildTransactionRunner(
					chatRepository,
					messageRepository,
				),
				inboundMessage: buildInboundMessage({ dbMessageId: undefined }),
				userId: asUserId("user-123"),
				idGenerator: buildIdGenerator(),
				clock: buildClock(),
				logger: buildLogger(),
			});

			expect(messageRepository.save).toHaveBeenCalledWith({
				messages: [expect.objectContaining({ chatId: "chat-123" })],
			});
			expect(messageRepository.appendParts).not.toHaveBeenCalled();
			expect(result.chatId).toBe("chat-123");
		});
	});

	describe("transcript append flow (dbMessageId defined with body)", () => {
		it("appends transcript parts when dbMessageId is defined and body exists", async () => {
			const messageRepository = buildMessageRepository();
			const chatRepository = buildChatRepository();

			await saveInboundToMessageAndGetHistory({
				transactionRunner: buildTransactionRunner(
					chatRepository,
					messageRepository,
				),
				inboundMessage: buildInboundMessage({
					dbMessageId: asMessageId("existing-msg-1"),
					body: "Transcribed audio content",
				}),
				userId: asUserId("user-123"),
				idGenerator: buildIdGenerator(),
				clock: buildClock(),
				logger: buildLogger(),
			});

			expect(messageRepository.appendParts).toHaveBeenCalledWith({
				id: asMessageId("existing-msg-1"),
				parts: [{ type: "text", text: "Transcribed audio content" }],
			});
			expect(messageRepository.save).not.toHaveBeenCalled();
		});

		it("removes last message from existingMessages when appending transcript", async () => {
			const existingMessages: Message[] = [
				{
					id: "msg-1",
					chatId: asChatId("chat-123"),
					role: "user",
					source: "whatsapp",
					parts: [{ type: "text", text: "First message" }],
					attachments: [],
					metadata: {},
					createdAt: new Date("2024-03-01T10:00:00Z"),
				},
				{
					id: "msg-2",
					chatId: asChatId("chat-123"),
					role: "user",
					source: "whatsapp",
					parts: [],
					attachments: [
						{ name: "audio.ogg", url: "...", contentType: "audio/ogg" },
					],
					metadata: {},
					createdAt: new Date("2024-03-01T11:00:00Z"),
				},
			];

			const chatRepository = buildChatRepository({
				getByIdWithMessages: vi.fn().mockResolvedValue({
					messages: existingMessages,
				}),
			});
			const messageRepository = buildMessageRepository();

			const result = await saveInboundToMessageAndGetHistory({
				transactionRunner: buildTransactionRunner(
					chatRepository,
					messageRepository,
				),
				inboundMessage: buildInboundMessage({
					dbMessageId: asMessageId("msg-2"),
					body: "Transcribed audio",
				}),
				userId: asUserId("user-123"),
				idGenerator: buildIdGenerator(),
				clock: buildClock(),
				logger: buildLogger(),
			});

			expect(result.existingMessages).toHaveLength(1);
			expect(result.existingMessages[0].id).toBe("msg-1");
		});
	});

	describe("unexpected empty body flow (dbMessageId defined without body)", () => {
		it("logs error when dbMessageId is defined but body is empty", async () => {
			const logger = buildLogger();
			const messageRepository = buildMessageRepository();
			const chatRepository = buildChatRepository();

			await saveInboundToMessageAndGetHistory({
				transactionRunner: buildTransactionRunner(
					chatRepository,
					messageRepository,
				),
				inboundMessage: buildInboundMessage({
					dbMessageId: asMessageId("existing-msg-1"),
					body: undefined,
				}),
				userId: asUserId("user-123"),
				idGenerator: buildIdGenerator(),
				clock: buildClock(),
				logger,
			});

			expect(logger.log).toHaveBeenCalledWith("error", {
				event: "whatsapp.processing.unexpected_empty_body",
				details: {
					messageId: asMessageId("existing-msg-1"),
				},
			});
			expect(messageRepository.save).not.toHaveBeenCalled();
			expect(messageRepository.appendParts).not.toHaveBeenCalled();
		});

		it("logs error when dbMessageId is defined but body is empty string", async () => {
			const logger = buildLogger();
			const messageRepository = buildMessageRepository();
			const chatRepository = buildChatRepository();

			await saveInboundToMessageAndGetHistory({
				transactionRunner: buildTransactionRunner(
					chatRepository,
					messageRepository,
				),
				inboundMessage: buildInboundMessage({
					dbMessageId: asMessageId("existing-msg-1"),
					body: "",
				}),
				userId: asUserId("user-123"),
				idGenerator: buildIdGenerator(),
				clock: buildClock(),
				logger,
			});

			expect(logger.log).toHaveBeenCalledWith("error", {
				event: "whatsapp.processing.unexpected_empty_body",
				details: {
					messageId: asMessageId("existing-msg-1"),
				},
			});
		});
	});

	describe("existing chat handling", () => {
		it("fetches existing messages when chat already exists", async () => {
			const chatRepository = buildChatRepository({
				saveOrGetExisting: vi.fn().mockResolvedValue({
					chat: { id: asChatId("chat-123") },
					status: "existing",
				}),
			});
			const messageRepository = buildMessageRepository();

			await saveInboundToMessageAndGetHistory({
				transactionRunner: buildTransactionRunner(
					chatRepository,
					messageRepository,
				),
				inboundMessage: buildInboundMessage(),
				userId: asUserId("user-123"),
				idGenerator: buildIdGenerator(),
				clock: buildClock(),
				logger: buildLogger(),
			});

			expect(chatRepository.getByIdWithMessages).toHaveBeenCalledWith({
				chatId: asChatId("chat-123"),
			});
		});

		it("does not fetch messages for new chat", async () => {
			const chatRepository = buildChatRepository({
				saveOrGetExisting: vi.fn().mockResolvedValue({
					chat: { id: asChatId("chat-123") },
					status: "created",
				}),
			});
			const messageRepository = buildMessageRepository();

			await saveInboundToMessageAndGetHistory({
				transactionRunner: buildTransactionRunner(
					chatRepository,
					messageRepository,
				),
				inboundMessage: buildInboundMessage(),
				userId: asUserId("user-123"),
				idGenerator: buildIdGenerator(),
				clock: buildClock(),
				logger: buildLogger(),
			});

			expect(chatRepository.getByIdWithMessages).not.toHaveBeenCalled();
		});

		it("returns empty array when getByIdWithMessages returns null", async () => {
			const chatRepository = buildChatRepository({
				saveOrGetExisting: vi.fn().mockResolvedValue({
					chat: { id: asChatId("chat-123") },
					status: "existing",
				}),
				getByIdWithMessages: vi.fn().mockResolvedValue(null),
			});
			const messageRepository = buildMessageRepository();

			const result = await saveInboundToMessageAndGetHistory({
				transactionRunner: buildTransactionRunner(
					chatRepository,
					messageRepository,
				),
				inboundMessage: buildInboundMessage(),
				userId: asUserId("user-123"),
				idGenerator: buildIdGenerator(),
				clock: buildClock(),
				logger: buildLogger(),
			});

			expect(result.existingMessages).toEqual([]);
		});
	});

	describe("chat title generation", () => {
		it("uses profileName when available", async () => {
			const chatRepository = buildChatRepository({
				saveOrGetExisting: vi.fn().mockResolvedValue({
					chat: { id: asChatId("chat-123") },
					status: "created",
				}),
			});
			const messageRepository = buildMessageRepository();

			await saveInboundToMessageAndGetHistory({
				transactionRunner: buildTransactionRunner(
					chatRepository,
					messageRepository,
				),
				inboundMessage: buildInboundMessage({ profileName: "John Doe" }),
				userId: asUserId("user-123"),
				idGenerator: buildIdGenerator(),
				clock: buildClock(),
				logger: buildLogger(),
			});

			expect(chatRepository.saveOrGetExisting).toHaveBeenCalledWith(
				expect.objectContaining({
					title: "WhatsApp John Doe",
				}),
			);
		});

		it("falls back to phone number when profileName is undefined", async () => {
			const chatRepository = buildChatRepository({
				saveOrGetExisting: vi.fn().mockResolvedValue({
					chat: { id: asChatId("chat-123") },
					status: "created",
				}),
			});
			const messageRepository = buildMessageRepository();

			await saveInboundToMessageAndGetHistory({
				transactionRunner: buildTransactionRunner(
					chatRepository,
					messageRepository,
				),
				inboundMessage: buildInboundMessage({
					profileName: undefined,
					fromNumber: toWhatsAppNumber("+15559876543"),
				}),
				userId: asUserId("user-123"),
				idGenerator: buildIdGenerator(),
				clock: buildClock(),
				logger: buildLogger(),
			});

			expect(chatRepository.saveOrGetExisting).toHaveBeenCalledWith(
				expect.objectContaining({
					title: "WhatsApp whatsapp:+15559876543",
				}),
			);
		});
	});
});
