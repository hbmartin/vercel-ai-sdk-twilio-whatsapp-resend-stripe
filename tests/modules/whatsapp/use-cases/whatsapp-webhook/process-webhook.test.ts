import type { Span } from "@opentelemetry/api";
import { describe, expect, it, vi } from "vitest";
import type { Chat, ChatRepository } from "@/modules/chats";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import type { TransactionRunner } from "@/modules/kernel/application/ports/transaction-runner";
import { asChatId, asMessageSid, asUserId } from "@/modules/kernel/domain";
import type { MessageRepository } from "@/modules/messages";
import type { ClaimOutcome } from "@/modules/webhooks";
import { asWebhookLogId, type WebhookLogRepository } from "@/modules/webhooks";
import type { WhatsAppAiResponder } from "@/modules/whatsapp/application/ports/whatsapp-ai-responder";
import type { WhatsAppLogger } from "@/modules/whatsapp/application/ports/whatsapp-logger";
import type { WhatsAppMessenger } from "@/modules/whatsapp/application/ports/whatsapp-messenger";
import { processWebhookSuccess } from "@/modules/whatsapp/application/use-cases/whatsapp-webhook/process-webhook";
import type {
	HandleWhatsAppWebhookDependencies,
	WhatsAppTransactionContext,
} from "@/modules/whatsapp/application/use-cases/whatsapp-webhook/types";
import type { InboundMessage } from "@/modules/whatsapp/domain";
import { toE164PhoneNumber, toWhatsAppNumber } from "@/modules/whatsapp/domain";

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

const buildSpan = (): Span => ({
	setAttribute: vi.fn(),
	setStatus: vi.fn(),
	end: vi.fn(),
	recordException: vi.fn(),
	isRecording: vi.fn().mockReturnValue(true),
	updateName: vi.fn(),
	addEvent: vi.fn(),
	spanContext: vi.fn().mockReturnValue({
		traceId: "trace-id",
		spanId: "span-id",
		traceFlags: 0,
	}),
	setAttributes: vi.fn(),
	addLink: vi.fn(),
});

describe("processWebhookSuccess", () => {
	describe("claim for processing", () => {
		it("calls tryClaimForProcessing with correct params", async () => {
			const webhookLogRepository = buildWebhookLogRepository();
			const dependencies = buildDependencies({ webhookLogRepository });
			const payload = buildInboundMessage();
			const span = buildSpan();

			await processWebhookSuccess({
				dependencies,
				payload,
				requestUrl: "https://example.com/webhook",
				span,
			});

			expect(webhookLogRepository.tryClaimForProcessing).toHaveBeenCalledWith({
				messageSid: payload.messageSid,
				requestUrl: "https://example.com/webhook",
				source: "whatsapp",
			});
		});

		it("returns undefined and sets span attributes when claim fails with already_processed", async () => {
			const claimResult: ClaimOutcome = {
				claimed: false,
				reason: "already_processed",
			};
			const webhookLogRepository = buildWebhookLogRepository({
				tryClaimForProcessing: vi.fn().mockResolvedValue(claimResult),
			});
			const dependencies = buildDependencies({ webhookLogRepository });
			const payload = buildInboundMessage();
			const span = buildSpan();

			const result = await processWebhookSuccess({
				dependencies,
				payload,
				requestUrl: "https://example.com/webhook",
				span,
			});

			expect(result).toBeUndefined();
			expect(span.setAttribute).toHaveBeenCalledWith(
				"whatsapp.claim_failed",
				true,
			);
			expect(span.setAttribute).toHaveBeenCalledWith(
				"whatsapp.claim_failure_reason",
				"already_processed",
			);
			expect(span.setAttribute).toHaveBeenCalledWith(
				"whatsapp.duplicate",
				true,
			);
		});

		it("returns undefined and sets span attributes when claim fails with already_processing", async () => {
			const claimResult: ClaimOutcome = {
				claimed: false,
				reason: "already_processing",
			};
			const webhookLogRepository = buildWebhookLogRepository({
				tryClaimForProcessing: vi.fn().mockResolvedValue(claimResult),
			});
			const dependencies = buildDependencies({ webhookLogRepository });
			const payload = buildInboundMessage();
			const span = buildSpan();

			const result = await processWebhookSuccess({
				dependencies,
				payload,
				requestUrl: "https://example.com/webhook",
				span,
			});

			expect(result).toBeUndefined();
			expect(span.setAttribute).toHaveBeenCalledWith(
				"whatsapp.claim_failed",
				true,
			);
			expect(span.setAttribute).toHaveBeenCalledWith(
				"whatsapp.claim_failure_reason",
				"already_processing",
			);
			expect(span.setAttribute).toHaveBeenCalledWith(
				"whatsapp.duplicate",
				true,
			);
		});

		it("returns undefined and sets span attributes when claim fails with already_claimed", async () => {
			const claimResult: ClaimOutcome = {
				claimed: false,
				reason: "already_claimed",
			};
			const webhookLogRepository = buildWebhookLogRepository({
				tryClaimForProcessing: vi.fn().mockResolvedValue(claimResult),
			});
			const dependencies = buildDependencies({ webhookLogRepository });
			const payload = buildInboundMessage();
			const span = buildSpan();

			const result = await processWebhookSuccess({
				dependencies,
				payload,
				requestUrl: "https://example.com/webhook",
				span,
			});

			expect(result).toBeUndefined();
			expect(span.setAttribute).toHaveBeenCalledWith(
				"whatsapp.claim_failed",
				true,
			);
			expect(span.setAttribute).toHaveBeenCalledWith(
				"whatsapp.claim_failure_reason",
				"already_claimed",
			);
			expect(span.setAttribute).toHaveBeenCalledWith(
				"whatsapp.duplicate",
				true,
			);
		});

		it("throws ClaimFailedError when claim fails with not_found", async () => {
			const claimResult: ClaimOutcome = {
				claimed: false,
				reason: "not_found",
			};
			const webhookLogRepository = buildWebhookLogRepository({
				tryClaimForProcessing: vi.fn().mockResolvedValue(claimResult),
			});
			const dependencies = buildDependencies({ webhookLogRepository });
			const payload = buildInboundMessage();
			const span = buildSpan();

			await expect(
				processWebhookSuccess({
					dependencies,
					payload,
					requestUrl: "https://example.com/webhook",
					span,
				}),
			).rejects.toThrow("Failed to claim webhook for processing: not_found");

			expect(span.setAttribute).toHaveBeenCalledWith(
				"whatsapp.claim_failed",
				true,
			);
			expect(span.setAttribute).toHaveBeenCalledWith(
				"whatsapp.claim_failure_reason",
				"not_found",
			);
			expect(span.setAttribute).not.toHaveBeenCalledWith(
				"whatsapp.duplicate",
				true,
			);
		});

		it("throws ClaimFailedError when claim fails with db_error", async () => {
			const claimResult: ClaimOutcome = {
				claimed: false,
				reason: "db_error",
			};
			const webhookLogRepository = buildWebhookLogRepository({
				tryClaimForProcessing: vi.fn().mockResolvedValue(claimResult),
			});
			const dependencies = buildDependencies({ webhookLogRepository });
			const payload = buildInboundMessage();
			const span = buildSpan();

			await expect(
				processWebhookSuccess({
					dependencies,
					payload,
					requestUrl: "https://example.com/webhook",
					span,
				}),
			).rejects.toThrow("Failed to claim webhook for processing: db_error");

			expect(span.setAttribute).toHaveBeenCalledWith(
				"whatsapp.claim_failed",
				true,
			);
			expect(span.setAttribute).toHaveBeenCalledWith(
				"whatsapp.claim_failure_reason",
				"db_error",
			);
			expect(span.setAttribute).not.toHaveBeenCalledWith(
				"whatsapp.duplicate",
				true,
			);
		});

		it("does not process webhook when claim fails", async () => {
			const claimResult: ClaimOutcome = {
				claimed: false,
				reason: "already_processing",
			};
			const aiResponder = buildAiResponder();
			const webhookLogRepository = buildWebhookLogRepository({
				tryClaimForProcessing: vi.fn().mockResolvedValue(claimResult),
			});
			const dependencies = buildDependencies({
				webhookLogRepository,
				aiResponder,
			});
			const payload = buildInboundMessage();
			const span = buildSpan();

			await processWebhookSuccess({
				dependencies,
				payload,
				requestUrl: "https://example.com/webhook",
				span,
			});

			expect(aiResponder.generateResponse).not.toHaveBeenCalled();
		});

		it("processes webhook when claim succeeds", async () => {
			const webhookLogRepository = buildWebhookLogRepository({
				tryClaimForProcessing: vi.fn().mockResolvedValue({ claimed: true }),
			});
			const dependencies = buildDependencies({ webhookLogRepository });
			const payload = buildInboundMessage();
			const span = buildSpan();

			const result = await processWebhookSuccess({
				dependencies,
				payload,
				requestUrl: "https://example.com/webhook",
				span,
			});

			expect(result).toBe("chat-123");
		});
	});
});
