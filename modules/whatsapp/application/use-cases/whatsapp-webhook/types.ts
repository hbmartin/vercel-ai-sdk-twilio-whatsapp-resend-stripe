import type { ChatRepository } from "@/modules/chats";
import type { NormalizedEmail } from "@/modules/kernel";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import type { TransactionRunner } from "@/modules/kernel/application/ports/transaction-runner";
import type { ChatId, E164PhoneNumber, UserId } from "@/modules/kernel/domain";
import type { MessageRepository } from "@/modules/messages";
import type { User } from "@/modules/users";
import type { WebhookLogRepository } from "@/modules/webhooks";
import type { MigrateMediaUrlsParams } from "@/modules/whatsapp/domain";
import type { InboundMessage } from "../../../domain";
import type { InboundMessageInterceptor } from "../../ports/inbound-message-interceptor";
import type { WhatsAppAiResponder } from "../../ports/whatsapp-ai-responder";
import type { WhatsAppLogger } from "../../ports/whatsapp-logger";
import type { WhatsAppMessenger } from "../../ports/whatsapp-messenger";

export interface WhatsAppTransactionContext {
	chatRepository: ChatRepository;
	messageRepository: MessageRepository;
}

export interface AdminOverrideSnapshot {
	adminId: UserId;
	adminEmail: NormalizedEmail;
}

export interface UserAndSaveDependencies {
	logger: WhatsAppLogger;
	transactionRunner: TransactionRunner<WhatsAppTransactionContext>;
	idGenerator: IdGenerator;
	getUserByPhone: (params: { phone: E164PhoneNumber }) => Promise<User | null>;
	messenger: WhatsAppMessenger;
	webhookLogRepository: WebhookLogRepository;
	clock: Clock;
}

export interface GenerateAndSendDependencies {
	getAdminOverrideForChat: (params: {
		chatId: ChatId;
	}) => Promise<AdminOverrideSnapshot | null>;
	logger: WhatsAppLogger;
	webhookLogRepository: WebhookLogRepository;
	aiResponder: WhatsAppAiResponder;
	messageRepository: MessageRepository;
	messenger: WhatsAppMessenger;
	idGenerator: IdGenerator;

	clock: Clock;
}
export interface HandleWhatsAppWebhookDependencies
	extends GenerateAndSendDependencies,
		UserAndSaveDependencies {
	triggerMediaMigration: (params: MigrateMediaUrlsParams) => Promise<void>;
	inboundMessageInterceptor?: InboundMessageInterceptor;
}

export namespace HandleWhatsAppWebhook {
	export interface Params {
		payload: InboundMessage;
		requestUrl: string;
	}
}
