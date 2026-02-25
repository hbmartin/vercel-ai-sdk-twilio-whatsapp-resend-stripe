import { describe, expect, it, vi } from "vitest";
import type { ChatRepository } from "@/modules/chats/application/ports/chat-repository";
import { type NormalizedEmail, normalizedEmailSchema } from "@/modules/kernel";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import type { TransactionRunner } from "@/modules/kernel/application/ports/transaction-runner";
import { asChatId, asMessageSid, asUserId } from "@/modules/kernel/domain";
import type { E164PhoneNumber } from "@/modules/kernel/domain/phone";
import type { MessageRepository } from "@/modules/messages/application/ports/message-repository";
import type { Message } from "@/modules/messages/domain/message";
import type { User } from "@/modules/users/domain";
import { asWebhookLogId, type WebhookLogRepository } from "@/modules/webhooks";
import {
	createCreatePendingWebhookLog,
	createHandleWhatsAppWebhook,
	createSaveWebhookLog,
	type InboundMessage,
	sourceLabel,
	toE164PhoneNumber,
	toWhatsAppNumber,
	type WhatsAppAiResponder,
	type WhatsAppLogger,
	type WhatsAppMessenger,
} from "@/modules/whatsapp";
import type {
	HandleWhatsAppWebhookDependencies,
	WhatsAppTransactionContext,
} from "@/modules/whatsapp/application/use-cases/handle-whatsapp-webhook";

const fixedNow = new Date("2024-01-01T00:00:00.000Z");

const buildClock = (): Clock => ({
	now: () => fixedNow,
});

const buildIdGenerator = (): IdGenerator => ({
	generate: () => `id-${crypto.randomUUID()}`,
});

const buildGetUserByPhone = (
	user: User | null = null,
): ((params: { phone: E164PhoneNumber }) => Promise<User | null>) =>
	vi.fn().mockResolvedValue(user);

const buildChatRepository = (
	overrides: Partial<ChatRepository> = {},
): ChatRepository => ({
	save: vi.fn().mockResolvedValue(undefined),
	saveOrGetExisting: vi
		.fn()
		.mockResolvedValue({ chat: { id: "chat-1" }, status: "created" }),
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

const buildWebhookLogRepository = (
	overrides: Partial<WebhookLogRepository> = {},
): WebhookLogRepository => ({
	getByMessageSid: vi.fn().mockResolvedValue(null),
	getDeliveryStatus: vi.fn().mockResolvedValue(null),
	createPending: vi
		.fn()
		.mockResolvedValue({ outcome: "created", id: asWebhookLogId("log-1") }),
	tryClaimForProcessing: vi.fn().mockResolvedValue({ claimed: true }),
	upsertByMessageSid: vi.fn().mockResolvedValue({
		id: asWebhookLogId("log-1"),
		source: sourceLabel,
		direction: null,
		status: "processing",
		deliveryStatus: null,
		deliveryStatusUpdatedAt: null,
		requestUrl: null,
		messageSid: asMessageSid("SM00000000000000000000000000000001"),
		fromNumber: null,
		toNumber: null,
		payload: null,
		error: null,
		createdAt: fixedNow,
	}),
	updateDeliveryStatus: vi.fn().mockResolvedValue({ previousStatus: null }),
	findStuckDeliveryStatuses: vi.fn().mockResolvedValue([]),
	countByDeliveryStatus: vi.fn().mockResolvedValue({}),
	save: vi.fn().mockResolvedValue(undefined),
	...overrides,
});

const buildMessenger = (
	overrides: Partial<WhatsAppMessenger> = {},
): WhatsAppMessenger => ({
	sendTypingIndicator: vi.fn().mockResolvedValue(undefined),
	sendMessageWithRetry: vi.fn().mockResolvedValue({
		sid: asMessageSid("SM00000000000000000000000000000001"),
		status: "sent",
	}),
	getErrorMetadata: vi.fn().mockReturnValue(undefined),
	...overrides,
});

const buildLogger = (): WhatsAppLogger => ({
	log: vi.fn(),
});

const buildAiResponder = (
	overrides: Partial<WhatsAppAiResponder> = {},
): WhatsAppAiResponder => ({
	generateResponse: vi.fn().mockResolvedValue("AI response"),
	...overrides,
});

const buildTransactionRunner = (
	context: WhatsAppTransactionContext,
): TransactionRunner<WhatsAppTransactionContext> => ({
	run: (operation) => operation(context),
});

const buildAdminOverrideLookup = (
	override: Awaited<
		ReturnType<HandleWhatsAppWebhookDependencies["getAdminOverrideForChat"]>
	> = null,
): HandleWhatsAppWebhookDependencies["getAdminOverrideForChat"] =>
	vi.fn().mockResolvedValue(override);

const buildPayload = (
	overrides: Partial<InboundMessage> = {},
): InboundMessage => ({
	messageSid: asMessageSid("SM00000000000000000000000000000123"),
	fromNumber: toWhatsAppNumber("+15555550123"),
	toNumber: toWhatsAppNumber("+15555550456"),
	body: "Hello",
	profileName: "Tester",
	waId: "15555550123",
	numMedia: 0,
	attachments: [],
	...overrides,
});

describe("whatsapp use cases", () => {
	it("creates pending webhook logs with inbound numbers", async () => {
		const webhookLogRepository = buildWebhookLogRepository({
			createPending: vi
				.fn()
				.mockResolvedValue({ outcome: "created", id: "log-1" }),
		});
		const createPendingWebhookLog = createCreatePendingWebhookLog({
			webhookLogRepository,
		});

		await createPendingWebhookLog({
			requestUrl: "https://example.com/webhook",
			payload: buildPayload(),
		});

		expect(webhookLogRepository.createPending).toHaveBeenCalledWith({
			source: sourceLabel,
			requestUrl: "https://example.com/webhook",
			messageSid: asMessageSid("SM00000000000000000000000000000123"),
			fromNumber: toE164PhoneNumber("+15555550123"),
			toNumber: toE164PhoneNumber("+15555550456"),
			payload: expect.objectContaining({
				messageSid: "SM00000000000000000000000000000123",
			}),
		});
	});

	it("saves webhook logs with WhatsApp source", async () => {
		const webhookLogRepository = buildWebhookLogRepository({
			save: vi.fn().mockResolvedValue(undefined),
		});
		const saveWebhookLog = createSaveWebhookLog({ webhookLogRepository });

		await saveWebhookLog({
			direction: "outbound",
			status: "sent",
			requestUrl: "https://example.com/webhook",
			messageSid: asMessageSid("SM00000000000000000000000000000999"),
			fromNumber: toE164PhoneNumber("+15555550123"),
			toNumber: toE164PhoneNumber("+15555550456"),
			payload: { message: "Hi" },
		});

		expect(webhookLogRepository.save).toHaveBeenCalledWith({
			source: sourceLabel,
			direction: "outbound",
			status: "sent",
			requestUrl: "https://example.com/webhook",
			messageSid: asMessageSid("SM00000000000000000000000000000999"),
			fromNumber: toE164PhoneNumber("+15555550123"),
			toNumber: toE164PhoneNumber("+15555550456"),
			payload: { message: "Hi" },
		});
	});

	it("handles inbound webhook for existing user", async () => {
		const chatId = asChatId("chat-1");
		const userId = asUserId("user-1");
		const payload = buildPayload();
		const user = {
			id: userId,
			email: "user@example.com" as NormalizedEmail,
			phone: toE164PhoneNumber("+15555550123"),
		};
		const getUserByPhone = buildGetUserByPhone(user);
		const inboundMessages: Message[] = [];
		const chatRepository = buildChatRepository({
			getLatestChatWithMessages: vi.fn().mockResolvedValue({
				chat: {
					id: chatId,
					userId,
					title: "Chat",
					createdAt: fixedNow,
					lastContext: null,
					messageSid: null,
				},
				messages: inboundMessages,
			}),
		});
		const messageRepository = buildMessageRepository();
		const webhookLogRepository = buildWebhookLogRepository({
			upsertByMessageSid: vi.fn().mockResolvedValue({
				id: asWebhookLogId("log-1"),
				source: sourceLabel,
				direction: null,
				status: "processing",
				deliveryStatus: null,
				deliveryStatusUpdatedAt: null,
				requestUrl: null,
				messageSid: payload.messageSid,
				fromNumber: null,
				toNumber: null,
				payload: null,
				error: null,
				createdAt: fixedNow,
			}),
		});
		const messenger = buildMessenger({
			sendMessageWithRetry: vi.fn().mockResolvedValue({
				sid: asMessageSid("SM00000000000000000000000000000002"),
				status: "sent",
			}),
		});
		const aiResponder = buildAiResponder({
			generateResponse: vi.fn().mockResolvedValue("AI response"),
		});
		const logger = buildLogger();
		const clock = buildClock();
		const idGenerator = buildIdGenerator();

		const transactionRunner = buildTransactionRunner({
			chatRepository,
			messageRepository,
		});

		const dependencies: HandleWhatsAppWebhookDependencies = {
			getUserByPhone,
			chatRepository,
			messageRepository,
			webhookLogRepository,
			aiResponder,
			messenger,
			logger,
			clock,
			idGenerator,
			transactionRunner,
			getAdminOverrideForChat: buildAdminOverrideLookup(),
			senderConfig: { whatsappFrom: toE164PhoneNumber("+15555550456") },
			triggerMediaMigration: vi.fn().mockResolvedValue(undefined),
			receiveTwilioAndRespond: vi.fn().mockResolvedValue(asChatId("chat-1")),
		};

		const handleWhatsAppWebhook = createHandleWhatsAppWebhook(dependencies);

		const result = await handleWhatsAppWebhook({
			payload,
			requestUrl: "https://example.com/webhook",
		});

		expect(result).toBe(chatId);
		expect(messageRepository.save).toHaveBeenCalledTimes(2);
		expect(messenger.sendMessageWithRetry).toHaveBeenCalledWith(
			expect.objectContaining({
				to: "whatsapp:+15555550123",
				from: "whatsapp:+15555550456",
				response: "AI response",
			}),
		);
		expect(messageRepository.updateMetadata).toHaveBeenCalledWith(
			expect.objectContaining({
				metadata: expect.objectContaining({
					sendStatus: "sent",
					messageSid: "SM00000000000000000000000000000002",
				}),
			}),
		);
		expect(getUserByPhone).toHaveBeenCalledWith({
			phone: toE164PhoneNumber("+15555550123"),
		});
	});

	it("skips AI response when admin override is active", async () => {
		const chatId = asChatId("chat-1");
		const userId = asUserId("user-1");
		const payload = buildPayload();
		const user = {
			id: userId,
			email: "user@example.com" as NormalizedEmail,
			phone: toE164PhoneNumber("+15555550123"),
		};
		const getUserByPhone = buildGetUserByPhone(user);
		const chatRepository = buildChatRepository({
			getLatestChatWithMessages: vi.fn().mockResolvedValue({
				chat: {
					id: chatId,
					userId,
					title: "Chat",
					createdAt: fixedNow,
					lastContext: null,
					messageSid: null,
				},
				messages: [],
			}),
		});
		const messageRepository = buildMessageRepository();
		const webhookLogRepository = buildWebhookLogRepository();
		const aiResponder = buildAiResponder({
			generateResponse: vi.fn().mockResolvedValue("AI response"),
		});
		const messenger = buildMessenger();

		const transactionRunner = buildTransactionRunner({
			chatRepository,
			messageRepository,
		});

		const handleWhatsAppWebhook = createHandleWhatsAppWebhook({
			getUserByPhone,
			chatRepository,
			messageRepository,
			webhookLogRepository,
			aiResponder,
			messenger,
			logger: buildLogger(),
			clock: buildClock(),
			idGenerator: buildIdGenerator(),
			transactionRunner,
			getAdminOverrideForChat: buildAdminOverrideLookup({
				adminId: asUserId("admin-1"),
				adminEmail: normalizedEmailSchema.parse("admin@example.com"),
			}),
			senderConfig: { whatsappFrom: toE164PhoneNumber("+15555550456") },
		});

		const result = await handleWhatsAppWebhook({
			payload,
			requestUrl: "https://example.com/webhook",
		});

		expect(result).toBe(chatId);
		expect(aiResponder.generateResponse).not.toHaveBeenCalled();
		expect(messenger.sendMessageWithRetry).not.toHaveBeenCalled();
	});

	it("skips AI response when body is empty", async () => {
		const chatId = asChatId("chat-1");
		const userId = asUserId("user-1");
		const payload = buildPayload({ body: "   " });
		const user = {
			id: userId,
			email: "user@example.com" as NormalizedEmail,
			phone: toE164PhoneNumber("+15555550123"),
		};
		const getUserByPhone = buildGetUserByPhone(user);
		const chatRepository = buildChatRepository({
			getLatestChatWithMessages: vi.fn().mockResolvedValue({
				chat: {
					id: chatId,
					userId,
					title: "Chat",
					createdAt: fixedNow,
					lastContext: null,
					messageSid: null,
				},
				messages: [],
			}),
		});
		const messageRepository = buildMessageRepository();
		const webhookLogRepository = buildWebhookLogRepository();
		const aiResponder = buildAiResponder({
			generateResponse: vi.fn().mockResolvedValue("AI response"),
		});
		const messenger = buildMessenger();
		const logger = buildLogger();

		const transactionRunner = buildTransactionRunner({
			chatRepository,
			messageRepository,
		});

		const handleWhatsAppWebhook = createHandleWhatsAppWebhook({
			getUserByPhone,
			chatRepository,
			messageRepository,
			webhookLogRepository,
			aiResponder,
			messenger,
			logger,
			clock: buildClock(),
			idGenerator: buildIdGenerator(),
			transactionRunner,
			getAdminOverrideForChat: buildAdminOverrideLookup(),
			senderConfig: { whatsappFrom: toE164PhoneNumber("+15555550456") },
		});

		const result = await handleWhatsAppWebhook({
			payload,
			requestUrl: "https://example.com/webhook",
		});

		expect(result).toBe(chatId);
		expect(aiResponder.generateResponse).not.toHaveBeenCalled();
		expect(messenger.sendMessageWithRetry).not.toHaveBeenCalled();
		expect(messageRepository.save).toHaveBeenCalledTimes(1);
		expect(logger.log).toHaveBeenCalledWith(
			"info",
			expect.objectContaining({
				event: "whatsapp.processing.empty_body_skipped",
				chatId,
			}),
		);
	});

	it("stores Twilio conversation sid when creating a new chat", async () => {
		const payload = buildPayload({
			messageSid: asMessageSid("SM00000000000000000000000000000123"),
		});
		const userId = asUserId("user-1");
		const user = {
			id: userId,
			email: "user@example.com" as NormalizedEmail,
			phone: toE164PhoneNumber("+15555550123"),
		};
		const getUserByPhone = buildGetUserByPhone(user);
		const chatRepository = buildChatRepository({
			getLatestChatWithMessages: vi.fn().mockResolvedValue(null),
			save: vi.fn().mockResolvedValue(undefined),
		});
		const messageRepository = buildMessageRepository();
		const webhookLogRepository = buildWebhookLogRepository();

		const transactionRunner = buildTransactionRunner({
			chatRepository,
			messageRepository,
		});

		const handleWhatsAppWebhook = createHandleWhatsAppWebhook({
			getUserByPhone,
			chatRepository,
			messageRepository,
			webhookLogRepository,
			aiResponder: buildAiResponder(),
			messenger: buildMessenger(),
			logger: buildLogger(),
			clock: buildClock(),
			idGenerator: buildIdGenerator(),
			transactionRunner,
			getAdminOverrideForChat: buildAdminOverrideLookup(),
			senderConfig: { whatsappFrom: toE164PhoneNumber("+15555550456") },
		});

		await handleWhatsAppWebhook({
			payload,
			requestUrl: "https://example.com/webhook",
		});

		expect(chatRepository.saveOrGetExisting).toHaveBeenCalledWith(
			expect.objectContaining({
				messageSid: payload.messageSid,
			}),
		);
	});

	it("uses existing chat when saveOrGetExisting returns status: existing", async () => {
		const existingChatId = asChatId("existing-chat-1");
		const payload = buildPayload({
			messageSid: asMessageSid("SM00000000000000000000000000000123"),
		});
		const userId = asUserId("user-1");
		const user = {
			id: userId,
			email: "user@example.com" as NormalizedEmail,
			phone: toE164PhoneNumber("+15555550123"),
		};
		const getUserByPhone = buildGetUserByPhone(user);
		const chatRepository = buildChatRepository({
			getLatestChatWithMessages: vi.fn().mockResolvedValue(null),
			saveOrGetExisting: vi.fn().mockResolvedValue({
				chat: {
					id: existingChatId,
					userId,
					title: "Existing Chat",
					createdAt: fixedNow,
					lastContext: null,
					messageSid: payload.messageSid,
				},
				status: "existing",
			}),
		});
		const messageRepository = buildMessageRepository();
		const webhookLogRepository = buildWebhookLogRepository();
		const messenger = buildMessenger({
			sendMessageWithRetry: vi.fn().mockResolvedValue({
				sid: asMessageSid("SM00000000000000000000000000000002"),
				status: "sent",
			}),
		});

		const transactionRunner = buildTransactionRunner({
			chatRepository,
			messageRepository,
		});

		const handleWhatsAppWebhook = createHandleWhatsAppWebhook({
			getUserByPhone,
			chatRepository,
			messageRepository,
			webhookLogRepository,
			aiResponder: buildAiResponder(),
			messenger,
			logger: buildLogger(),
			clock: buildClock(),
			idGenerator: buildIdGenerator(),
			transactionRunner,
			getAdminOverrideForChat: buildAdminOverrideLookup(),
			senderConfig: { whatsappFrom: toE164PhoneNumber("+15555550456") },
		});

		const result = await handleWhatsAppWebhook({
			payload,
			requestUrl: "https://example.com/webhook",
		});

		expect(result).toBe(existingChatId);
		expect(chatRepository.saveOrGetExisting).toHaveBeenCalledWith(
			expect.objectContaining({
				messageSid: payload.messageSid,
			}),
		);
		expect(messageRepository.save).toHaveBeenCalledWith({
			messages: expect.arrayContaining([
				expect.objectContaining({
					chatId: existingChatId,
				}),
			]),
		});
	});

	it("logs processing error when user is missing", async () => {
		const payload = buildPayload();
		const webhookLogRepository = buildWebhookLogRepository({
			upsertByMessageSid: vi.fn().mockResolvedValue({
				id: asWebhookLogId("log-1"),
				source: sourceLabel,
				direction: null,
				status: "processing_error",
				deliveryStatus: null,
				deliveryStatusUpdatedAt: null,
				requestUrl: null,
				messageSid: payload.messageSid,
				fromNumber: null,
				toNumber: null,
				payload: null,
				error: null,
				createdAt: fixedNow,
			}),
		});

		const handleWhatsAppWebhook = createHandleWhatsAppWebhook({
			getUserByPhone: buildGetUserByPhone(null),
			chatRepository: buildChatRepository(),
			messageRepository: buildMessageRepository(),
			webhookLogRepository,
			aiResponder: buildAiResponder(),
			messenger: buildMessenger(),
			logger: buildLogger(),
			clock: buildClock(),
			idGenerator: buildIdGenerator(),
			transactionRunner: buildTransactionRunner({
				chatRepository: buildChatRepository(),
				messageRepository: buildMessageRepository(),
			}),
			getAdminOverrideForChat: buildAdminOverrideLookup(),
			senderConfig: { whatsappFrom: toE164PhoneNumber("+15555550456") },
		});

		const result = await handleWhatsAppWebhook({
			payload,
			requestUrl: "https://example.com/webhook",
		});

		expect(result).toBeUndefined();
		expect(webhookLogRepository.upsertByMessageSid).toHaveBeenCalledWith(
			expect.objectContaining({
				status: "processing_error",
				messageSid: payload.messageSid,
			}),
		);
	});

	it("logs typing indicator failure and continues processing", async () => {
		const chatId = asChatId("chat-1");
		const userId = asUserId("user-1");
		const payload = buildPayload();
		const user = {
			id: userId,
			email: "user@example.com" as NormalizedEmail,
			phone: toE164PhoneNumber("+15555550123"),
		};
		const getUserByPhone = buildGetUserByPhone(user);
		const chatRepository = buildChatRepository({
			getLatestChatWithMessages: vi.fn().mockResolvedValue({
				chat: {
					id: chatId,
					userId,
					title: "Chat",
					createdAt: fixedNow,
					lastContext: null,
					messageSid: null,
				},
				messages: [],
			}),
		});
		const messageRepository = buildMessageRepository();
		const webhookLogRepository = buildWebhookLogRepository({
			save: vi.fn().mockResolvedValue(undefined),
		});
		const messenger = buildMessenger({
			sendTypingIndicator: vi
				.fn()
				.mockRejectedValue(new Error("typing failed")),
		});

		const handleWhatsAppWebhook = createHandleWhatsAppWebhook({
			getUserByPhone,
			chatRepository,
			messageRepository,
			webhookLogRepository,
			aiResponder: buildAiResponder(),
			messenger,
			logger: buildLogger(),
			clock: buildClock(),
			idGenerator: buildIdGenerator(),
			transactionRunner: buildTransactionRunner({
				chatRepository,
				messageRepository,
			}),
			getAdminOverrideForChat: buildAdminOverrideLookup(),
			senderConfig: { whatsappFrom: toE164PhoneNumber("+15555550456") },
		});

		await handleWhatsAppWebhook({
			payload,
			requestUrl: "https://example.com/webhook",
		});

		expect(webhookLogRepository.save).toHaveBeenCalledWith(
			expect.objectContaining({
				source: sourceLabel,
				status: "typing_failed",
				messageSid: payload.messageSid,
			}),
		);
	});

	it("records send failure details and marks outbound message failed", async () => {
		const chatId = asChatId("chat-1");
		const userId = asUserId("user-1");
		const payload = buildPayload();
		const user = {
			id: userId,
			email: "user@example.com" as NormalizedEmail,
			phone: toE164PhoneNumber("+15555550123"),
		};
		const getUserByPhone = buildGetUserByPhone(user);
		const chatRepository = buildChatRepository({
			getLatestChatWithMessages: vi.fn().mockResolvedValue({
				chat: {
					id: chatId,
					userId,
					title: "Chat",
					createdAt: fixedNow,
					lastContext: null,
					messageSid: null,
				},
				messages: [],
			}),
		});
		const messageRepository = buildMessageRepository();
		const webhookLogRepository = buildWebhookLogRepository({
			save: vi.fn().mockResolvedValue(undefined),
		});
		const sendError = Object.assign(new Error("send failed"), { attempts: 2 });
		const messenger = buildMessenger({
			sendMessageWithRetry: vi.fn().mockRejectedValue(sendError),
			getErrorMetadata: vi.fn().mockReturnValue({
				status: "500",
				code: 123,
				moreInfo: "https://example.com",
				details: { reason: "rate_limit" },
			}),
		});

		const handleWhatsAppWebhook = createHandleWhatsAppWebhook({
			getUserByPhone,
			chatRepository,
			messageRepository,
			webhookLogRepository,
			aiResponder: buildAiResponder(),
			messenger,
			logger: buildLogger(),
			clock: buildClock(),
			idGenerator: buildIdGenerator(),
			transactionRunner: buildTransactionRunner({
				chatRepository,
				messageRepository,
			}),
			getAdminOverrideForChat: buildAdminOverrideLookup(),
			senderConfig: { whatsappFrom: toE164PhoneNumber("+15555550456") },
		});

		const result = await handleWhatsAppWebhook({
			payload,
			requestUrl: "https://example.com/webhook",
		});

		expect(result).toBe(chatId);
		expect(messageRepository.updateMetadata).toHaveBeenCalledWith(
			expect.objectContaining({
				metadata: expect.objectContaining({
					sendStatus: "failed",
					sendError: "Failed to send WhatsApp message after retries",
				}),
			}),
		);
		expect(webhookLogRepository.save).toHaveBeenCalledWith(
			expect.objectContaining({
				source: sourceLabel,
				status: "send_failed",
				error: "send failed",
				payload: expect.objectContaining({
					message: "AI response",
					errorDetails: expect.objectContaining({
						attempts: 2,
						twilioCode: 123,
					}),
				}),
			}),
		);
	});
});
