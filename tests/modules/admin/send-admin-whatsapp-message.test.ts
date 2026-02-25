import { describe, expect, it, vi } from "vitest";
import { createSendAdminWhatsAppMessage } from "@/modules/admin";
import type { AdminMessagesRepository } from "@/modules/admin/application/ports/admin-messages-repository";
import { normalizedEmailSchema } from "@/modules/kernel";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import { isAppError } from "@/modules/kernel/domain/errors";
import { asChatId, asUserId } from "@/modules/kernel/domain/ids";
import type { MessageRepository } from "@/modules/messages/application/ports/message-repository";
import { userSchema } from "@/modules/users/domain/user";
import type { WhatsAppMessenger } from "@/modules/whatsapp";
import { toE164PhoneNumber } from "@/modules/whatsapp";

const fixedNow = new Date("2024-01-01T00:00:00.000Z");

const buildClock = (): Clock => ({
	now: () => fixedNow,
});

const buildIdGenerator = (): IdGenerator => ({
	generate: () => "msg-1",
});

const buildAdminMessagesRepository = (
	overrides: Partial<AdminMessagesRepository> = {},
): AdminMessagesRepository => ({
	listUsersWithChats: vi.fn(),
	getUserChats: vi.fn(),
	getUserChatMessages: vi.fn(),
	getChatOwner: vi.fn(),
	getChatUserWithLatestInboundWaId: vi.fn(),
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
	...overrides,
});

const buildMessenger = (
	overrides: Partial<WhatsAppMessenger> = {},
): WhatsAppMessenger => ({
	sendTypingIndicator: vi.fn().mockResolvedValue(undefined),
	sendMessageWithRetry: vi.fn().mockResolvedValue({
		sid: "SM00000000000000000000000000000123",
		status: "sent",
	}),
	getErrorMetadata: vi.fn().mockReturnValue(undefined),
	...overrides,
});

describe("createSendAdminWhatsAppMessage", () => {
	it("sends a WhatsApp message when override is active", async () => {
		const actorUserId = asUserId("admin-1");
		const chatId = asChatId("chat-1");
		const user = userSchema.parse({
			id: "user-1",
			name: "User Example",
			email: "user@example.com",
			phone: toE164PhoneNumber("+15555551234"),
			kind: "internal",
			status: "active",
		});

		const messagesRepository = buildAdminMessagesRepository({
			getChatUserWithLatestInboundWaId: vi.fn().mockResolvedValue({
				outcome: "ok",
				user,
				waId: "wa-123",
			}),
		});
		const messageRepository = buildMessageRepository();
		const messenger = buildMessenger();
		const getAdminOverrideStatus = vi.fn().mockResolvedValue({
			adminId: actorUserId,
			adminEmail: normalizedEmailSchema.parse("admin@example.com"),
			chatId,
			activatedAt: 0,
		});

		const sendAdminWhatsAppMessage = createSendAdminWhatsAppMessage({
			messagesRepository,
			messageRepository,
			getAdminOverrideStatus,
			assertPermission: vi.fn().mockResolvedValue(undefined),
			messenger,
			twilioConfig: { whatsappFrom: toE164PhoneNumber("+15555550123") },
			clock: buildClock(),
			idGenerator: buildIdGenerator(),
		});

		const result = await sendAdminWhatsAppMessage({
			actorUserId,
			actorEmail: normalizedEmailSchema.parse("admin@example.com"),
			chatId,
			messageText: "Hello there",
		});

		expect(result.success).toBe(true);
		expect(result.messageSid).toBe("SM00000000000000000000000000000123");
		expect(
			messagesRepository.getChatUserWithLatestInboundWaId,
		).toHaveBeenCalledWith(chatId);
		expect(messenger.sendMessageWithRetry).toHaveBeenCalledWith({
			to: "whatsapp:+15555551234",
			from: toE164PhoneNumber("+15555550123"),
			response: "Hello there",
		});
	});

	it("throws when override is missing", async () => {
		const sendAdminWhatsAppMessage = createSendAdminWhatsAppMessage({
			messagesRepository: buildAdminMessagesRepository(),
			messageRepository: buildMessageRepository(),
			getAdminOverrideStatus: vi.fn().mockResolvedValue(null),
			assertPermission: vi.fn().mockResolvedValue(undefined),
			messenger: buildMessenger(),
			twilioConfig: { whatsappFrom: toE164PhoneNumber("+15555550123") },
			clock: buildClock(),
			idGenerator: buildIdGenerator(),
		});

		try {
			await sendAdminWhatsAppMessage({
				actorUserId: asUserId("admin-2"),
				actorEmail: normalizedEmailSchema.parse("admin@example.com"),
				chatId: asChatId("chat-2"),
				messageText: "Hello",
			});
			throw new Error("Expected error");
		} catch (error) {
			expect(isAppError(error)).toBe(true);
			if (isAppError(error)) {
				expect(error.code).toBe("forbidden:chat");
			}
		}
	});

	it("throws PermissionDeniedError when actor lacks permission", async () => {
		const permissionError = Object.assign(new Error("Permission denied."), {
			code: "forbidden:api",
			category: "forbidden",
		});
		const sendAdminWhatsAppMessage = createSendAdminWhatsAppMessage({
			messagesRepository: buildAdminMessagesRepository(),
			messageRepository: buildMessageRepository(),
			getAdminOverrideStatus: vi.fn(),
			assertPermission: vi.fn().mockRejectedValue(permissionError),
			messenger: buildMessenger(),
			twilioConfig: { whatsappFrom: toE164PhoneNumber("+15555550123") },
			clock: buildClock(),
			idGenerator: buildIdGenerator(),
		});

		await expect(
			sendAdminWhatsAppMessage({
				actorUserId: asUserId("admin-1"),
				actorEmail: normalizedEmailSchema.parse("admin@example.com"),
				chatId: asChatId("chat-1"),
				messageText: "Hello",
			}),
		).rejects.toMatchObject({ code: "forbidden:api" });
	});
});
