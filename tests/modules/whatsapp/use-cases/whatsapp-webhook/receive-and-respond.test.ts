import { describe, expect, it, vi } from "vitest";
import type { Chat, ChatRepository } from "@/modules/chats";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import type { TransactionRunner } from "@/modules/kernel/application/ports/transaction-runner";
import type { ChatId } from "@/modules/kernel/domain";
import { asChatId, asMessageSid, asUserId } from "@/modules/kernel/domain";
import type { NormalizedEmail } from "@/modules/kernel/validation/email";
import type { Message, MessageRepository } from "@/modules/messages";
import { asWebhookLogId, type WebhookLogRepository } from "@/modules/webhooks";
import type { WhatsAppAiResponder } from "@/modules/whatsapp/application/ports/whatsapp-ai-responder";
import type { WhatsAppLogger } from "@/modules/whatsapp/application/ports/whatsapp-logger";
import type { WhatsAppMessenger } from "@/modules/whatsapp/application/ports/whatsapp-messenger";
import { createReceiveTwilioAndRespond } from "@/modules/whatsapp/application/use-cases/whatsapp-webhook/receive-and-respond";
import type {
	AdminOverrideSnapshot,
	HandleWhatsAppWebhookDependencies,
	WhatsAppTransactionContext,
} from "@/modules/whatsapp/application/use-cases/whatsapp-webhook/types";
import type { InboundMessage } from "@/modules/whatsapp/domain";
import { toE164PhoneNumber, toWhatsAppNumber } from "@/modules/whatsapp/domain";

interface ReceiveTwilioAndRespondParams {
	dependencies: HandleWhatsAppWebhookDependencies;
	inboundMessage: InboundMessage;
}

async function receiveTwilioAndRespond(
	params: ReceiveTwilioAndRespondParams,
): Promise<ChatId> {
	const fn = createReceiveTwilioAndRespond(params.dependencies);
	return fn(params.inboundMessage);
}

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

const buildAiResponder = (
	overrides: Partial<WhatsAppAiResponder> = {},
): WhatsAppAiResponder => ({
	generateResponse: vi.fn().mockResolvedValue("AI response text"),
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
	upsertByMessageSid: vi.fn().mockResolvedValue(null),
	updateDeliveryStatus: vi.fn().mockResolvedValue({ previousStatus: null }),
	findStuckDeliveryStatuses: vi.fn().mockResolvedValue([]),
	countByDeliveryStatus: vi.fn().mockResolvedValue({}),
	save: vi.fn().mockResolvedValue(undefined),
	...overrides,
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
			status: "created",
		}),
		getByIdWithMessages: vi.fn().mockResolvedValue({
			messages: [],
		}),
		...overrides,
	}) as unknown as ChatRepository;

const buildMessageRepository = (
	overrides: Partial<MessageRepository> = {},
): MessageRepository =>
	({
		save: vi.fn().mockResolvedValue(undefined),
		updateMetadata: vi.fn().mockResolvedValue(undefined),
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

const buildDependencies = (
	overrides: Partial<HandleWhatsAppWebhookDependencies> = {},
): HandleWhatsAppWebhookDependencies => {
	const chatRepository = buildChatRepository();
	const messageRepository = buildMessageRepository();

	return {
		getUserByPhone: vi.fn().mockResolvedValue({
			id: asUserId("user-123"),
			phone: toE164PhoneNumber("+15559876543"),
		}),
		chatRepository,
		messageRepository,
		webhookLogRepository: buildWebhookLogRepository(),
		aiResponder: buildAiResponder(),
		messenger: buildMessenger(),
		logger: buildLogger(),
		clock: buildClock(),
		idGenerator: buildIdGenerator(),
		transactionRunner: buildTransactionRunner(
			chatRepository,
			messageRepository,
		),
		getAdminOverrideForChat: vi.fn().mockResolvedValue(null),
		senderConfig: {
			whatsappFrom: toE164PhoneNumber("+15551234567"),
		},
		triggerMediaMigration: vi.fn().mockResolvedValue(undefined),
		...overrides,
	};
};

describe("receiveTwilioAndRespond", () => {
	describe("happy path - user found and message processed", () => {
		it("returns chatId after successful processing", async () => {
			const dependencies = buildDependencies();
			const payload = buildInboundMessage();

			const chatId = await receiveTwilioAndRespond({
				dependencies,
				inboundMessage: payload,
			});

			expect(chatId).toBe("chat-123");
		});

		it("generates AI response for non-empty body", async () => {
			const aiResponder = buildAiResponder();
			const dependencies = buildDependencies({ aiResponder });
			const payload = buildInboundMessage({ body: "Hello!" });

			await receiveTwilioAndRespond({
				dependencies,
				inboundMessage: payload,
			});

			expect(aiResponder.generateResponse).toHaveBeenCalledWith(
				expect.objectContaining({
					payload,
				}),
			);
		});

		it("sends AI response via messenger", async () => {
			const messenger = buildMessenger();
			const dependencies = buildDependencies({ messenger });
			const payload = buildInboundMessage({ body: "Hello!" });

			await receiveTwilioAndRespond({
				dependencies,
				inboundMessage: payload,
			});

			expect(messenger.sendMessageWithRetry).toHaveBeenCalled();
		});

		it("sends typing indicator before generating response", async () => {
			const messenger = buildMessenger();
			const dependencies = buildDependencies({ messenger });
			const payload = buildInboundMessage({ body: "Hello!" });

			await receiveTwilioAndRespond({
				dependencies,
				inboundMessage: payload,
			});

			expect(messenger.sendTypingIndicator).toHaveBeenCalledWith(
				payload.messageSid,
			);
		});

		it("does not wait for typing indicator before generating AI response", async () => {
			let releaseTypingIndicator: (() => void) | undefined;
			const typingIndicatorStarted = vi.fn();
			const messenger = buildMessenger({
				sendTypingIndicator: vi.fn().mockImplementation(async () => {
					typingIndicatorStarted();
					await new Promise<void>((resolve) => {
						releaseTypingIndicator = resolve;
					});
				}),
			});
			const aiResponder = buildAiResponder();
			const dependencies = buildDependencies({ messenger, aiResponder });
			const payload = buildInboundMessage({ body: "Hello!" });

			const responsePromise = receiveTwilioAndRespond({
				dependencies,
				inboundMessage: payload,
			});

			await vi.waitFor(() => {
				expect(typingIndicatorStarted).toHaveBeenCalledTimes(1);
				expect(aiResponder.generateResponse).toHaveBeenCalledTimes(1);
			});

			releaseTypingIndicator?.();
			await responsePromise;
		});

		it("logs processing started event", async () => {
			const logger = buildLogger();
			const dependencies = buildDependencies({ logger });
			const payload = buildInboundMessage();

			await receiveTwilioAndRespond({
				dependencies,
				inboundMessage: payload,
			});

			expect(logger.log).toHaveBeenCalledWith(
				"info",
				expect.objectContaining({
					event: "whatsapp.processing.started",
					direction: "inbound",
				}),
			);
		});
	});

	describe("user not found - unregistered user notification", () => {
		it("throws error when user not found", async () => {
			const dependencies = buildDependencies({
				getUserByPhone: vi.fn().mockResolvedValue(null),
			});
			const payload = buildInboundMessage();

			await expect(
				receiveTwilioAndRespond({
					dependencies,
					inboundMessage: payload,
				}),
			).rejects.toThrow("User not found");
		});

		it("logs warning when user not found", async () => {
			const logger = buildLogger();
			const dependencies = buildDependencies({
				getUserByPhone: vi.fn().mockResolvedValue(null),
				logger,
			});
			const payload = buildInboundMessage();

			await expect(
				receiveTwilioAndRespond({
					dependencies,
					inboundMessage: payload,
				}),
			).rejects.toThrow();

			expect(logger.log).toHaveBeenCalledWith(
				"warn",
				expect.objectContaining({
					event: "whatsapp.processing.user_not_found",
				}),
			);
		});

		it("notifies unregistered user via messenger", async () => {
			const messenger = buildMessenger();
			const dependencies = buildDependencies({
				getUserByPhone: vi.fn().mockResolvedValue(null),
				messenger,
			});
			const payload = buildInboundMessage();

			await expect(
				receiveTwilioAndRespond({
					dependencies,
					inboundMessage: payload,
				}),
			).rejects.toThrow();

			expect(messenger.sendMessageWithRetry).toHaveBeenCalled();
		});
	});

	describe("admin override active", () => {
		it("returns chatId without generating AI response when admin override is active", async () => {
			const aiResponder = buildAiResponder();
			const adminOverride: AdminOverrideSnapshot = {
				adminId: asUserId("admin-123"),
				adminEmail: "admin@example.com" as NormalizedEmail,
			};
			const dependencies = buildDependencies({
				getAdminOverrideForChat: vi.fn().mockResolvedValue(adminOverride),
				aiResponder,
			});
			const payload = buildInboundMessage({ body: "Hello!" });

			const chatId = await receiveTwilioAndRespond({
				dependencies,
				inboundMessage: payload,
			});

			expect(chatId).toBe("chat-123");
			expect(aiResponder.generateResponse).not.toHaveBeenCalled();
		});

		it("logs admin override active event", async () => {
			const logger = buildLogger();
			const adminOverride: AdminOverrideSnapshot = {
				adminId: asUserId("admin-123"),
				adminEmail: "admin@example.com" as NormalizedEmail,
			};
			const dependencies = buildDependencies({
				getAdminOverrideForChat: vi.fn().mockResolvedValue(adminOverride),
				logger,
			});
			const payload = buildInboundMessage({ body: "Hello!" });

			await receiveTwilioAndRespond({
				dependencies,
				inboundMessage: payload,
			});

			expect(logger.log).toHaveBeenCalledWith(
				"info",
				expect.objectContaining({
					event: "whatsapp.processing.admin_override_active",
					details: expect.objectContaining({
						adminId: adminOverride.adminId,
						adminEmail: adminOverride.adminEmail,
					}),
				}),
			);
		});
	});

	describe("empty body handling", () => {
		it("returns chatId without generating AI response when body is empty", async () => {
			const aiResponder = buildAiResponder();
			const dependencies = buildDependencies({ aiResponder });
			const payload = buildInboundMessage({ body: "" });

			const chatId = await receiveTwilioAndRespond({
				dependencies,
				inboundMessage: payload,
			});

			expect(chatId).toBe("chat-123");
			expect(aiResponder.generateResponse).not.toHaveBeenCalled();
		});

		it("returns chatId without generating AI response when body is whitespace only", async () => {
			const aiResponder = buildAiResponder();
			const dependencies = buildDependencies({ aiResponder });
			const payload = buildInboundMessage({ body: "   \n\t  " });

			const chatId = await receiveTwilioAndRespond({
				dependencies,
				inboundMessage: payload,
			});

			expect(chatId).toBe("chat-123");
			expect(aiResponder.generateResponse).not.toHaveBeenCalled();
		});

		it("returns chatId without generating AI response when body is undefined", async () => {
			const aiResponder = buildAiResponder();
			const dependencies = buildDependencies({ aiResponder });
			const payload = buildInboundMessage({ body: undefined });

			const chatId = await receiveTwilioAndRespond({
				dependencies,
				inboundMessage: payload,
			});

			expect(chatId).toBe("chat-123");
			expect(aiResponder.generateResponse).not.toHaveBeenCalled();
		});

		it("logs empty body skipped event", async () => {
			const logger = buildLogger();
			const dependencies = buildDependencies({ logger });
			const payload = buildInboundMessage({ body: "", numMedia: 1 });

			await receiveTwilioAndRespond({
				dependencies,
				inboundMessage: payload,
			});

			expect(logger.log).toHaveBeenCalledWith(
				"info",
				expect.objectContaining({
					event: "whatsapp.processing.empty_body_skipped",
					details: expect.objectContaining({
						numMedia: 1,
					}),
				}),
			);
		});
	});

	describe("message status updates", () => {
		it("marks message as sent when messenger succeeds", async () => {
			const messageRepository = buildMessageRepository();
			const chatRepository = buildChatRepository();
			const messenger = buildMessenger({
				sendMessageWithRetry: vi.fn().mockResolvedValue({
					sid: asMessageSid("SM00000000000000000000000000000001"),
					status: "sent",
				}),
			});
			const dependencies = buildDependencies({
				messenger,
				messageRepository,
				chatRepository,
				transactionRunner: buildTransactionRunner(
					chatRepository,
					messageRepository,
				),
			});
			const payload = buildInboundMessage({ body: "Hello!" });

			await receiveTwilioAndRespond({
				dependencies,
				inboundMessage: payload,
			});

			expect(messageRepository.save).toHaveBeenCalledTimes(2);
		});

		it("marks message as failed when messenger returns null", async () => {
			const messageRepository = buildMessageRepository();
			const chatRepository = buildChatRepository();
			const messenger = buildMessenger({
				sendMessageWithRetry: vi.fn().mockResolvedValue(null),
			});
			const dependencies = buildDependencies({
				messenger,
				messageRepository,
				chatRepository,
				transactionRunner: buildTransactionRunner(
					chatRepository,
					messageRepository,
				),
			});
			const payload = buildInboundMessage({ body: "Hello!" });

			await receiveTwilioAndRespond({
				dependencies,
				inboundMessage: payload,
			});

			expect(messageRepository.save).toHaveBeenCalled();
		});
	});

	describe("webhook logging", () => {
		it("saves outbound webhook log after sending response", async () => {
			const webhookLogRepository = buildWebhookLogRepository();
			const dependencies = buildDependencies({ webhookLogRepository });
			const payload = buildInboundMessage({ body: "Hello!" });

			await receiveTwilioAndRespond({
				dependencies,
				inboundMessage: payload,
			});

			expect(webhookLogRepository.save).toHaveBeenCalledWith(
				expect.objectContaining({
					direction: "outbound",
					status: "sent",
				}),
			);
		});

		it("saves not_sent status when messenger returns null", async () => {
			const webhookLogRepository = buildWebhookLogRepository();
			const messenger = buildMessenger({
				sendMessageWithRetry: vi.fn().mockResolvedValue(null),
			});
			const dependencies = buildDependencies({
				webhookLogRepository,
				messenger,
			});
			const payload = buildInboundMessage({ body: "Hello!" });

			await receiveTwilioAndRespond({
				dependencies,
				inboundMessage: payload,
			});

			expect(webhookLogRepository.save).toHaveBeenCalledWith(
				expect.objectContaining({
					status: "not_sent",
				}),
			);
		});
	});

	describe("existing chat with messages", () => {
		it("retrieves existing messages for existing chat", async () => {
			const existingMessages: Message[] = [
				{
					id: "msg-1",
					chatId: asChatId("chat-123"),
					role: "user",
					source: "whatsapp",
					parts: [{ type: "text", text: "Previous message" }],
					attachments: [],
					metadata: {},
					createdAt: new Date("2024-03-01T11:00:00Z"),
				},
			];

			const chatRepository = buildChatRepository({
				saveOrGetExisting: vi.fn().mockResolvedValue({
					chat: {
						id: asChatId("chat-123"),
						userId: asUserId("user-123"),
						title: "WhatsApp Test User",
						createdAt: new Date("2024-03-01T10:00:00Z"),
					},
					status: "existing",
				}),
				getByIdWithMessages: vi.fn().mockResolvedValue({
					messages: existingMessages,
				}),
			});
			const messageRepository = buildMessageRepository();
			const aiResponder = buildAiResponder();

			const dependencies = buildDependencies({
				chatRepository,
				messageRepository,
				aiResponder,
				transactionRunner: buildTransactionRunner(
					chatRepository,
					messageRepository,
				),
			});
			const payload = buildInboundMessage({ body: "Hello!" });

			await receiveTwilioAndRespond({
				dependencies,
				inboundMessage: payload,
			});

			expect(chatRepository.getByIdWithMessages).toHaveBeenCalledWith({
				chatId: asChatId("chat-123"),
			});
			expect(aiResponder.generateResponse).toHaveBeenCalled();
		});
	});

	describe("media migration trigger", () => {
		it("triggers media migration when attachments are present", async () => {
			const triggerMediaMigration = vi.fn().mockResolvedValue(undefined);
			const dependencies = buildDependencies({
				triggerMediaMigration,
			});
			const attachments = [
				{
					name: "image.jpg",
					url: "https://api.twilio.com/media/ME123",
					contentType: "image/jpeg",
				},
			];
			const payload = buildInboundMessage({
				body: "Check this image",
				numMedia: 1,
				attachments,
			});

			await receiveTwilioAndRespond({
				dependencies,
				inboundMessage: payload,
			});

			expect(triggerMediaMigration).toHaveBeenCalledWith({
				messageId: expect.stringContaining("generated-id-"),
				inboundMessage: payload,
			});
		});

		it("does not trigger media migration when no attachments", async () => {
			const triggerMediaMigration = vi.fn().mockResolvedValue(undefined);
			const dependencies = buildDependencies({
				triggerMediaMigration,
			});
			const payload = buildInboundMessage({
				body: "Hello!",
				numMedia: 0,
				attachments: [],
			});

			await receiveTwilioAndRespond({
				dependencies,
				inboundMessage: payload,
			});

			expect(triggerMediaMigration).not.toHaveBeenCalled();
		});

		it("logs warning and continues when trigger fails", async () => {
			const logger = buildLogger();
			const triggerMediaMigration = vi
				.fn()
				.mockRejectedValue(new Error("Workflow start failed"));
			const dependencies = buildDependencies({
				triggerMediaMigration,
				logger,
			});
			const attachments = [
				{
					name: "image.jpg",
					url: "https://api.twilio.com/media/ME123",
					contentType: "image/jpeg",
				},
			];
			const payload = buildInboundMessage({
				body: "Check this image",
				numMedia: 1,
				attachments,
			});

			const chatId = await receiveTwilioAndRespond({
				dependencies,
				inboundMessage: payload,
			});

			expect(chatId).toBe("chat-123");

			await vi.waitFor(() => {
				expect(logger.log).toHaveBeenCalledWith(
					"error",
					expect.objectContaining({
						event: "whatsapp.media.migration_trigger_failed",
						error: "Workflow start failed",
					}),
				);
			});
		});

		it("fires and forgets - does not block webhook response", async () => {
			let resolvePromise: () => void;
			const slowPromise = new Promise<void>((resolve) => {
				resolvePromise = resolve;
			});
			const triggerMediaMigration = vi.fn().mockReturnValue(slowPromise);
			const dependencies = buildDependencies({
				triggerMediaMigration,
			});
			const attachments = [
				{
					name: "image.jpg",
					url: "https://api.twilio.com/media/ME123",
					contentType: "image/jpeg",
				},
			];
			const payload = buildInboundMessage({
				body: "Check this image",
				numMedia: 1,
				attachments,
			});

			const chatId = await receiveTwilioAndRespond({
				dependencies,
				inboundMessage: payload,
			});

			expect(chatId).toBe("chat-123");
			expect(triggerMediaMigration).toHaveBeenCalled();

			resolvePromise?.();
		});
	});
});
