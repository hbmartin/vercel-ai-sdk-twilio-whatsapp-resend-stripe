import { describe, expect, it, vi } from "vitest";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import { asChatId, asMessageSid } from "@/modules/kernel/domain";
import { toE164PhoneNumber } from "@/modules/kernel/domain/phone";
import type { Logger } from "@/modules/kernel/observability";
import type { MessageRepository } from "@/modules/messages/application/ports/message-repository";
import { MESSAGE_SOURCE_VALUES } from "@/modules/messages/domain/message-source";
import { toWhatsAppNumber, type WhatsAppMessenger } from "@/modules/whatsapp";
import { sendTwilioMessage } from "@/modules/whatsapp/application/use-cases/send-twilio-message";

const fixedNow = new Date("2024-01-01T00:00:00.000Z");

const buildClock = (): Clock => ({
	now: () => fixedNow,
});

const buildIdGenerator = (): IdGenerator => ({
	generate: () => "test-message-id",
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

const buildMessenger = (
	overrides: Partial<WhatsAppMessenger> = {},
): WhatsAppMessenger => ({
	sendTypingIndicator: vi.fn().mockResolvedValue(undefined),
	sendMessageWithRetry: vi.fn().mockResolvedValue({
		sid: asMessageSid("SM00000000000000000000000000000123"),
		status: "sent",
	}),
	getErrorMetadata: vi.fn().mockReturnValue(undefined),
	...overrides,
});

const buildLogger = (): Logger => ({
	debug: vi.fn(),
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
});

describe("sendTwilioMessage", () => {
	it("creates message, saves to database, and sends via Twilio", async () => {
		const messageRepository = buildMessageRepository();
		const messenger = buildMessenger();
		const clock = buildClock();
		const idGenerator = buildIdGenerator();

		const result = await sendTwilioMessage(
			{
				chatId: asChatId("chat-1"),
				messageText: "Hello from admin",
				toNumber: toWhatsAppNumber("+15555550123"),
				fromNumber: toE164PhoneNumber("+15555550456"),
				source: MESSAGE_SOURCE_VALUES.admin,
				authorId: "admin-1",
				waId: "15555550123",
			},
			{
				messageRepository,
				messenger,
				clock,
				idGenerator,
			},
		);

		expect(result.success).toBe(true);
		expect(result.messageSid).toBe("SM00000000000000000000000000000123");
		expect(result.message.id).toBe("test-message-id");
		expect(result.message.role).toBe("assistant");
		expect(result.message.source).toBe(MESSAGE_SOURCE_VALUES.admin);
		expect(result.message.parts).toEqual([
			{ type: "text", text: "Hello from admin" },
		]);

		// Verify message was saved
		expect(messageRepository.save).toHaveBeenCalledTimes(1);
		expect(messageRepository.save).toHaveBeenCalledWith({
			messages: [
				expect.objectContaining({
					id: "test-message-id",
					chatId: "chat-1",
					role: "assistant",
					source: MESSAGE_SOURCE_VALUES.admin,
					parts: [{ type: "text", text: "Hello from admin" }],
					metadata: expect.objectContaining({
						direction: "outbound",
						sendStatus: "pending",
						toNumber: "whatsapp:+15555550123",
						fromNumber: "+15555550456",
						authorId: "admin-1",
						waId: "15555550123",
					}),
				}),
			],
		});

		// Verify message was sent via Twilio
		expect(messenger.sendMessageWithRetry).toHaveBeenCalledWith({
			to: "whatsapp:+15555550123",
			from: toE164PhoneNumber("+15555550456"),
			response: "Hello from admin",
		});

		// Verify metadata was updated to "sent"
		expect(messageRepository.updateMetadata).toHaveBeenCalledWith({
			id: "test-message-id",
			metadata: expect.objectContaining({
				sendStatus: "sent",
				messageSid: "SM00000000000000000000000000000123",
				sendError: null,
				sentAt: fixedNow.toISOString(),
			}),
		});
	});

	it("marks message as failed when Twilio send fails", async () => {
		const messageRepository = buildMessageRepository();
		const messenger = buildMessenger({
			sendMessageWithRetry: vi
				.fn()
				.mockRejectedValue(new Error("Twilio error: rate limit exceeded")),
		});
		const clock = buildClock();
		const idGenerator = buildIdGenerator();
		const logger = buildLogger();

		const result = await sendTwilioMessage(
			{
				chatId: asChatId("chat-1"),
				messageText: "Hello",
				toNumber: toE164PhoneNumber("+15555550123"),
				source: MESSAGE_SOURCE_VALUES.admin,
			},
			{
				messageRepository,
				messenger,
				clock,
				idGenerator,
				logger,
			},
		);

		expect(result.success).toBe(false);
		expect(result.error).toBe("Twilio error: rate limit exceeded");
		expect(result.messageSid).toBeUndefined();
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "whatsapp.send_message_failed",
				error: "Twilio error: rate limit exceeded",
				details: expect.objectContaining({
					chatId: "chat-1",
					messageId: "test-message-id",
				}),
			}),
		);

		// Verify message was still saved initially
		expect(messageRepository.save).toHaveBeenCalledTimes(1);

		// Verify metadata was updated to "failed"
		expect(messageRepository.updateMetadata).toHaveBeenCalledWith({
			id: "test-message-id",
			metadata: expect.objectContaining({
				sendStatus: "failed",
				messageSid: null,
				sendError: "Twilio error: rate limit exceeded",
				sentAt: null,
			}),
		});
	});

	it("handles optional parameters correctly", async () => {
		const messageRepository = buildMessageRepository();
		const messenger = buildMessenger();
		const clock = buildClock();
		const idGenerator = buildIdGenerator();

		const result = await sendTwilioMessage(
			{
				chatId: asChatId("chat-1"),
				messageText: "Minimal message",
				toNumber: toE164PhoneNumber("+15555550123"),
				source: MESSAGE_SOURCE_VALUES.whatsapp,
				// No fromNumber, authorId, or waId
			},
			{
				messageRepository,
				messenger,
				clock,
				idGenerator,
			},
		);

		expect(result.success).toBe(true);

		// Verify metadata doesn't include optional fields when not provided
		expect(messageRepository.save).toHaveBeenCalledWith({
			messages: [
				expect.objectContaining({
					source: MESSAGE_SOURCE_VALUES.whatsapp,
					metadata: expect.objectContaining({
						direction: "outbound",
						sendStatus: "pending",
						toNumber: toE164PhoneNumber("+15555550123"),
					}),
				}),
			],
		});

		const savedMetadata = (messageRepository.save as ReturnType<typeof vi.fn>)
			.mock.calls[0][0].messages[0].metadata;
		expect(savedMetadata).not.toHaveProperty("fromNumber");
		expect(savedMetadata).not.toHaveProperty("authorId");
		expect(savedMetadata).not.toHaveProperty("waId");
	});

	it("returns the updated message with sent status on success", async () => {
		const messageRepository = buildMessageRepository();
		const messenger = buildMessenger();
		const clock = buildClock();
		const idGenerator = buildIdGenerator();

		const result = await sendTwilioMessage(
			{
				chatId: asChatId("chat-1"),
				messageText: "Test message",
				toNumber: toE164PhoneNumber("+15555550123"),
				source: MESSAGE_SOURCE_VALUES.admin,
			},
			{
				messageRepository,
				messenger,
				clock,
				idGenerator,
			},
		);

		// Verify returned message matches what was persisted to DB
		expect(result.message.metadata).toEqual(
			expect.objectContaining({
				sendStatus: "sent",
				messageSid: "SM00000000000000000000000000000123",
				sendError: null,
				sentAt: fixedNow.toISOString(),
			}),
		);
	});

	it("returns the updated message with failed status on error", async () => {
		const messageRepository = buildMessageRepository();
		const messenger = buildMessenger({
			sendMessageWithRetry: vi
				.fn()
				.mockRejectedValue(new Error("Network error")),
		});
		const clock = buildClock();
		const idGenerator = buildIdGenerator();
		const logger = buildLogger();

		const result = await sendTwilioMessage(
			{
				chatId: asChatId("chat-1"),
				messageText: "Test message",
				toNumber: toE164PhoneNumber("+15555550123"),
				source: MESSAGE_SOURCE_VALUES.admin,
			},
			{
				messageRepository,
				messenger,
				clock,
				idGenerator,
				logger,
			},
		);

		// Verify returned message matches what was persisted to DB
		expect(result.message.metadata).toEqual(
			expect.objectContaining({
				sendStatus: "failed",
				messageSid: null,
				sendError: "Network error",
				sentAt: null,
			}),
		);
	});

	it("stringifies non-Error thrown values for error message", async () => {
		const messageRepository = buildMessageRepository();
		const messenger = buildMessenger({
			sendMessageWithRetry: vi.fn().mockRejectedValue({
				code: "RATE_LIMITED",
				message: "Too many requests",
			}),
		});
		const clock = buildClock();
		const idGenerator = buildIdGenerator();
		const logger = buildLogger();

		const result = await sendTwilioMessage(
			{
				chatId: asChatId("chat-1"),
				messageText: "Test message",
				toNumber: toE164PhoneNumber("+15555550123"),
				source: MESSAGE_SOURCE_VALUES.admin,
			},
			{
				messageRepository,
				messenger,
				clock,
				idGenerator,
				logger,
			},
		);

		expect(result.success).toBe(false);
		expect(result.error).toBe("[object Object]");

		expect(messageRepository.updateMetadata).toHaveBeenCalledWith({
			id: "test-message-id",
			metadata: expect.objectContaining({
				sendStatus: "failed",
				sendError: "[object Object]",
			}),
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "whatsapp.send_message_failed",
				error: "[object Object]",
				exception: undefined,
			}),
		);
	});

	it("preserves existing metadata fields when updating to sent status", async () => {
		const messageRepository = buildMessageRepository();
		const messenger = buildMessenger();
		const clock = buildClock();
		const idGenerator = buildIdGenerator();

		const result = await sendTwilioMessage(
			{
				chatId: asChatId("chat-1"),
				messageText: "Hello",
				toNumber: toWhatsAppNumber("+15555550123"),
				fromNumber: toE164PhoneNumber("+15555550456"),
				source: MESSAGE_SOURCE_VALUES.admin,
				authorId: "admin-user-1",
				authorEmail:
					"admin@example.com" as import("@/modules/kernel").NormalizedEmail,
				waId: "15555550123",
			},
			{
				messageRepository,
				messenger,
				clock,
				idGenerator,
			},
		);

		expect(result.success).toBe(true);

		// Verify metadata preserves original fields alongside sent status
		const updatedMetadata = (
			messageRepository.updateMetadata as ReturnType<typeof vi.fn>
		).mock.calls[0][0].metadata;

		expect(updatedMetadata).toMatchObject({
			direction: "outbound",
			toNumber: "whatsapp:+15555550123",
			fromNumber: "+15555550456",
			authorId: "admin-user-1",
			authorEmail: "admin@example.com",
			waId: "15555550123",
			sendStatus: "sent",
			messageSid: "SM00000000000000000000000000000123",
			sendError: null,
			sentAt: fixedNow.toISOString(),
		});
	});

	it("preserves existing metadata fields when updating to failed status", async () => {
		const messageRepository = buildMessageRepository();
		const messenger = buildMessenger({
			sendMessageWithRetry: vi.fn().mockRejectedValue(new Error("Send failed")),
		});
		const clock = buildClock();
		const idGenerator = buildIdGenerator();
		const logger = buildLogger();

		const result = await sendTwilioMessage(
			{
				chatId: asChatId("chat-1"),
				messageText: "Hello",
				toNumber: toWhatsAppNumber("+15555550123"),
				fromNumber: toE164PhoneNumber("+15555550456"),
				source: MESSAGE_SOURCE_VALUES.admin,
				authorId: "admin-user-1",
				waId: "15555550123",
			},
			{
				messageRepository,
				messenger,
				clock,
				idGenerator,
				logger,
			},
		);

		expect(result.success).toBe(false);

		// Verify metadata preserves original fields alongside failed status
		const updatedMetadata = (
			messageRepository.updateMetadata as ReturnType<typeof vi.fn>
		).mock.calls[0][0].metadata;

		expect(updatedMetadata).toMatchObject({
			direction: "outbound",
			toNumber: "whatsapp:+15555550123",
			fromNumber: "+15555550456",
			authorId: "admin-user-1",
			waId: "15555550123",
			sendStatus: "failed",
			messageSid: null,
			sendError: "Send failed",
			sentAt: null,
		});
	});

	it("logs error with full details when send attempt fails", async () => {
		const messageRepository = buildMessageRepository();
		const error = new Error("Connection timeout");
		const messenger = buildMessenger({
			sendMessageWithRetry: vi.fn().mockRejectedValue(error),
		});
		const clock = buildClock();
		const idGenerator = buildIdGenerator();
		const logger = buildLogger();

		await sendTwilioMessage(
			{
				chatId: asChatId("chat-123"),
				messageText: "Test",
				toNumber: toWhatsAppNumber("+15555550999"),
				fromNumber: toE164PhoneNumber("+15555550888"),
				source: MESSAGE_SOURCE_VALUES.whatsapp,
			},
			{
				messageRepository,
				messenger,
				clock,
				idGenerator,
				logger,
			},
		);

		expect(logger.error).toHaveBeenCalledWith({
			event: "whatsapp.send_message_failed",
			error: "Connection timeout",
			exception: error,
			details: {
				chatId: "chat-123",
				messageId: "test-message-id",
				toNumber: "whatsapp:+15555550999",
				fromNumber: "+15555550888",
			},
		});
	});
});
