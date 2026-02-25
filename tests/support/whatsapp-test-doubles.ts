import { vi } from "vitest";
import type { ChatRepository } from "@/modules/chats/application/ports/chat-repository";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import type { TransactionRunner } from "@/modules/kernel/application/ports/transaction-runner";
import {
	type E164PhoneNumber,
	toE164PhoneNumber,
} from "@/modules/kernel/domain";
import type { MessageRepository } from "@/modules/messages/application/ports/message-repository";
import type { User } from "@/modules/users/domain";
import type { WebhookLogRepository } from "@/modules/webhooks";
import type { ContentTemplatePort } from "@/modules/whatsapp/application/ports/content-template-port";
import type { DebuggerEventRepository } from "@/modules/whatsapp/application/ports/debugger-event-repository";
import type { MessageStatusPort } from "@/modules/whatsapp/application/ports/message-status-port";
import type { WhatsAppAiResponder } from "@/modules/whatsapp/application/ports/whatsapp-ai-responder";
import type { WhatsAppLogger } from "@/modules/whatsapp/application/ports/whatsapp-logger";
import type { WhatsAppMessenger } from "@/modules/whatsapp/application/ports/whatsapp-messenger";
import type { WhatsAppWebhookSignatureValidator } from "@/modules/whatsapp/application/ports/whatsapp-webhook-validator";
import type { WhatsAppTransactionContext } from "@/modules/whatsapp/application/use-cases/handle-whatsapp-webhook";
import type { TwilioConfig } from "@/modules/whatsapp/config";
import { TwilioContentApiError } from "@/modules/whatsapp/domain/template-errors";
import type { WhatsAppUseCaseDependencies } from "@/modules/whatsapp/factory";
import type { WhatsAppWebhookHandlerDependencies } from "@/modules/whatsapp/transport/http/whatsapp-webhook-handler";

export const createChatRepositoryStub = (): ChatRepository => ({
	save: vi.fn(),
	saveOrGetExisting: vi.fn(),
	deleteById: vi.fn(),
	deleteAllByUserId: vi.fn(),
	getByUserId: vi.fn(),
	getById: vi.fn(),
	getByIdWithMessages: vi.fn(),
	getLatestForUser: vi.fn(),
	getLatestChatWithMessages: vi.fn(),
});

export const createMessageRepositoryStub = (): MessageRepository => ({
	save: vi.fn(),
	getByChatId: vi.fn(),
	getById: vi.fn(),
	updateMetadata: vi.fn(),
	getUserMessageCount: vi.fn(),
	getUserMessageCountWithChatMessages: vi.fn(),
	getFailedOutboundMessages: vi.fn(),
	getLatestInboundWaIdByChatId: vi.fn(),
	updateAttachments: vi.fn(),
	appendParts: vi.fn(),
});

export const createWebhookLogRepositoryStub = (): WebhookLogRepository => ({
	getByMessageSid: vi.fn(),
	getDeliveryStatus: vi.fn(),
	createPending: vi.fn(),
	tryClaimForProcessing: vi.fn().mockResolvedValue({ claimed: true }),
	upsertByMessageSid: vi.fn(),
	updateDeliveryStatus: vi.fn(),
	findStuckDeliveryStatuses: vi.fn(),
	countByDeliveryStatus: vi.fn().mockResolvedValue({}),
	save: vi.fn(),
});

export const createWhatsAppAiResponderStub = (): WhatsAppAiResponder => ({
	generateResponse: vi.fn().mockResolvedValue("ok"),
});

export const createMessengerStub = (): WhatsAppMessenger => ({
	sendTypingIndicator: vi.fn().mockResolvedValue(undefined),
	sendMessageWithRetry: vi
		.fn()
		.mockResolvedValue({ sid: "sid", status: "sent" }),
	getErrorMetadata: vi.fn(),
});

export const createLoggerStub = (): WhatsAppLogger => ({
	log: vi.fn(),
});

export const createTransactionRunnerStub =
	(): TransactionRunner<WhatsAppTransactionContext> => ({
		run: vi.fn(),
	});

export const createClockStub = (date?: Date): Clock => ({
	now: () => date ?? new Date("2024-01-01T00:00:00.000Z"),
});

export const createIdGeneratorStub = (): IdGenerator => ({
	generate: vi.fn(() => "mock-id"),
});

export const createCacheGatewayStub = (): CacheGateway => ({
	get: vi.fn().mockResolvedValue(null),
	set: vi.fn().mockResolvedValue(undefined),
	delete: vi.fn().mockResolvedValue(undefined),
});

export const createSignatureValidatorStub =
	(): WhatsAppWebhookSignatureValidator => ({
		assertConfigured: vi.fn(),
		validateSignature: vi.fn().mockReturnValue(true),
	});

export const createTemplatePortStub = (): ContentTemplatePort => ({
	listTemplates: vi.fn().mockResolvedValue([]),
	getTemplate: vi.fn().mockResolvedValue(null),
	createTemplate: vi
		.fn()
		.mockRejectedValue(
			new TwilioContentApiError({ message: "Not implemented in test stub" }),
		),
	submitForApproval: vi
		.fn()
		.mockRejectedValue(
			new TwilioContentApiError({ message: "Not implemented in test stub" }),
		),
	deleteTemplate: vi.fn().mockResolvedValue(undefined),
	sendTemplateMessage: vi.fn().mockResolvedValue({ messageSid: "sid" }),
});

export const createMessageStatusPortStub = (): MessageStatusPort => ({
	fetchMessageStatus: vi.fn().mockResolvedValue(null),
});

export const createDebuggerEventRepositoryStub =
	(): DebuggerEventRepository => ({
		save: vi.fn().mockResolvedValue(undefined),
		listRecent: vi.fn().mockResolvedValue([]),
		countByLevel: vi
			.fn()
			.mockResolvedValue({ error: 0, warning: 0, notice: 0 }),
	});

export const createTwilioConfigStub = (
	overrides?: Partial<TwilioConfig>,
): TwilioConfig => ({
	accountSid: "AC123",
	authToken: "token",
	whatsappWebhookUrl: "https://example.com/api/whatsapp",
	statusCallbackUrl: "https://example.com/api/whatsapp/status",
	messagingServiceSid: "MG123",
	whatsappFrom: toE164PhoneNumber("+15551234567"),
	whatsappButtonsContentSid: null,
	hasSender: true,
	...overrides,
});

export interface WhatsAppUseCaseDepsOverrides {
	getUserByPhone?: (params: { phone: E164PhoneNumber }) => Promise<User | null>;
	chatRepository?: ChatRepository;
	messageRepository?: MessageRepository;
	webhookLogRepository?: WebhookLogRepository;
	aiResponder?: WhatsAppAiResponder;
	messenger?: WhatsAppMessenger;
	logger?: WhatsAppLogger;
	transactionRunner?: TransactionRunner<WhatsAppTransactionContext>;
	clock?: Clock;
	idGenerator?: IdGenerator;
	getAdminOverrideForChat?: WhatsAppUseCaseDependencies["getAdminOverrideForChat"];
	triggerMediaMigration?: WhatsAppUseCaseDependencies["triggerMediaMigration"];
	senderConfig?: {
		whatsappFrom: E164PhoneNumber;
		messagingServiceSid?: string | undefined;
	};
}

export const createWhatsAppUseCaseDeps = (
	overrides?: WhatsAppUseCaseDepsOverrides,
): WhatsAppUseCaseDependencies => ({
	getUserByPhone: overrides?.getUserByPhone ?? vi.fn().mockResolvedValue(null),
	messageRepository:
		overrides?.messageRepository ?? createMessageRepositoryStub(),
	webhookLogRepository:
		overrides?.webhookLogRepository ?? createWebhookLogRepositoryStub(),
	aiResponder: overrides?.aiResponder ?? createWhatsAppAiResponderStub(),
	messenger: overrides?.messenger ?? createMessengerStub(),
	logger: overrides?.logger ?? createLoggerStub(),
	transactionRunner:
		overrides?.transactionRunner ?? createTransactionRunnerStub(),
	clock: overrides?.clock ?? createClockStub(),
	idGenerator: overrides?.idGenerator ?? createIdGeneratorStub(),
	getAdminOverrideForChat:
		overrides?.getAdminOverrideForChat ?? vi.fn().mockResolvedValue(null),
	triggerMediaMigration:
		overrides?.triggerMediaMigration ?? vi.fn().mockResolvedValue(undefined),
});

export interface WebhookHandlerDepsOverrides {
	createUseCases?: () => ReturnType<
		typeof import("@/modules/whatsapp/factory").createWhatsAppUseCases
	>;
	signatureValidator?: WhatsAppWebhookSignatureValidator;
	logger?: WhatsAppLogger;
	getTwilioConfig?: () => TwilioConfig;
	clock?: Clock;
}

export const createWebhookHandlerDeps = (
	overrides?: WebhookHandlerDepsOverrides,
): WhatsAppWebhookHandlerDependencies => {
	const logger = overrides?.logger ?? createLoggerStub();
	const clock = overrides?.clock ?? createClockStub();

	return {
		createUseCases:
			overrides?.createUseCases ??
			(() => {
				const {
					createWhatsAppUseCases,
				} = require("@/modules/whatsapp/factory");
				return createWhatsAppUseCases(
					createWhatsAppUseCaseDeps({ logger, clock }),
				);
			}),
		signatureValidator:
			overrides?.signatureValidator ?? createSignatureValidatorStub(),
		logger,
		getTwilioConfig:
			overrides?.getTwilioConfig ?? (() => createTwilioConfigStub()),
		clock,
	};
};

export const createValidWebhookBody = (
	overrides: Record<string, string> = {},
): string =>
	new URLSearchParams({
		MessageSid: "SM00000000000000000000000000000123",
		From: "+15551234567",
		To: "+15557654321",
		...overrides,
	}).toString();

export const createValidStatusBody = (
	overrides: Record<string, string> = {},
): string =>
	new URLSearchParams({
		MessageSid: "SM00000000000000000000000000000123",
		MessageStatus: "delivered",
		AccountSid: "AC123",
		From: "whatsapp:+15551234567",
		To: "whatsapp:+15557654321",
		...overrides,
	}).toString();
