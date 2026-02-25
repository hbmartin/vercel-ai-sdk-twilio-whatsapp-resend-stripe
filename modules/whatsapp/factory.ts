import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { WebhookLogRepository } from "@/modules/webhooks";
import type { ContentTemplatePort } from "./application/ports/content-template-port";
import type { DebuggerEventRepository } from "./application/ports/debugger-event-repository";
import type { MessageStatusPort } from "./application/ports/message-status-port";
import { createCreatePendingWebhookLog } from "./application/use-cases/create-pending-webhook-log";
import { createCreateTemplate } from "./application/use-cases/create-template";
import { createDeleteTemplate } from "./application/use-cases/delete-template";
import { createGetDeliveryStatusSummary } from "./application/use-cases/get-delivery-status-summary";
import { createGetTemplate } from "./application/use-cases/get-template";
import { createHandleWhatsAppWebhook } from "./application/use-cases/handle-whatsapp-webhook";
import { createListDebuggerEvents } from "./application/use-cases/list-debugger-events";
import { createListTemplates } from "./application/use-cases/list-templates";
import { createReconcileDeliveryStatus } from "./application/use-cases/reconcile-delivery-status";
import { createSaveWebhookLog } from "./application/use-cases/save-webhook-log";
import { createSendBulkTemplateMessages } from "./application/use-cases/send-bulk-template-messages";
import { createSendTemplateMessage } from "./application/use-cases/send-template-message";
import { createSubmitTemplateApproval } from "./application/use-cases/submit-template-approval";
import { createSyncTemplates } from "./application/use-cases/sync-templates";
import { createUpdateDeliveryStatus } from "./application/use-cases/update-delivery-status";
import type { HandleWhatsAppWebhookDependencies } from "./application/use-cases/whatsapp-webhook";
import type { TwilioConfig } from "./config";

export interface WhatsAppUseCases {
	createPendingWebhookLog: ReturnType<typeof createCreatePendingWebhookLog>;
	handleWhatsAppWebhook: ReturnType<typeof createHandleWhatsAppWebhook>;
	saveWebhookLog: ReturnType<typeof createSaveWebhookLog>;
}

export interface TemplateUseCases {
	listTemplates: ReturnType<typeof createListTemplates>;
	syncTemplates: ReturnType<typeof createSyncTemplates>;
	getTemplate: ReturnType<typeof createGetTemplate>;
	createTemplate: ReturnType<typeof createCreateTemplate>;
	submitTemplateApproval: ReturnType<typeof createSubmitTemplateApproval>;
	deleteTemplate: ReturnType<typeof createDeleteTemplate>;
	sendTemplateMessage: ReturnType<typeof createSendTemplateMessage>;
	sendBulkTemplateMessages: ReturnType<typeof createSendBulkTemplateMessages>;
}

export type WhatsAppUseCaseDependencies = HandleWhatsAppWebhookDependencies;

export function createWhatsAppUseCases(
	dependencies: WhatsAppUseCaseDependencies,
): WhatsAppUseCases {
	return {
		createPendingWebhookLog: createCreatePendingWebhookLog({
			webhookLogRepository: dependencies.webhookLogRepository,
		}),
		handleWhatsAppWebhook: createHandleWhatsAppWebhook({
			getUserByPhone: dependencies.getUserByPhone,
			messageRepository: dependencies.messageRepository,
			webhookLogRepository: dependencies.webhookLogRepository,
			aiResponder: dependencies.aiResponder,
			messenger: dependencies.messenger,
			logger: dependencies.logger,
			clock: dependencies.clock,
			idGenerator: dependencies.idGenerator,
			transactionRunner: dependencies.transactionRunner,
			getAdminOverrideForChat: dependencies.getAdminOverrideForChat,
			triggerMediaMigration: dependencies.triggerMediaMigration,
		}),
		saveWebhookLog: createSaveWebhookLog({
			webhookLogRepository: dependencies.webhookLogRepository,
		}),
	};
}

export interface ReconcileDeliveryStatusUseCaseDependencies {
	webhookLogRepository: WebhookLogRepository;
	messageStatusPort: MessageStatusPort;
	clock: Clock;
	updateDeliveryStatus?: ReturnType<typeof createUpdateDeliveryStatus>;
}

export function createReconcileDeliveryStatusUseCase(
	dependencies: ReconcileDeliveryStatusUseCaseDependencies,
) {
	const updateDeliveryStatus =
		dependencies.updateDeliveryStatus ??
		createUpdateDeliveryStatus({
			webhookLogRepository: dependencies.webhookLogRepository,
			clock: dependencies.clock,
		});

	return createReconcileDeliveryStatus({
		webhookLogRepository: dependencies.webhookLogRepository,
		messageStatusPort: dependencies.messageStatusPort,
		updateDeliveryStatus,
		clock: dependencies.clock,
	});
}

export interface TemplateUseCaseDependencies {
	templatePort: ContentTemplatePort;
	cacheGateway: CacheGateway;
	clock: Clock;
	twilioConfig: TwilioConfig;
}

export function createTemplateUseCases(
	dependencies: TemplateUseCaseDependencies,
): TemplateUseCases {
	const sendTemplateMessage = createSendTemplateMessage({
		templatePort: dependencies.templatePort,
		twilioConfig: dependencies.twilioConfig,
	});
	const sendBulkTemplateMessages = createSendBulkTemplateMessages({
		templatePort: dependencies.templatePort,
		twilioConfig: dependencies.twilioConfig,
	});

	return {
		listTemplates: createListTemplates({
			templatePort: dependencies.templatePort,
			cacheGateway: dependencies.cacheGateway,
		}),
		syncTemplates: createSyncTemplates({
			templatePort: dependencies.templatePort,
			cacheGateway: dependencies.cacheGateway,
			clock: dependencies.clock,
		}),
		getTemplate: createGetTemplate({ templatePort: dependencies.templatePort }),
		createTemplate: createCreateTemplate({
			templatePort: dependencies.templatePort,
			cacheGateway: dependencies.cacheGateway,
		}),
		submitTemplateApproval: createSubmitTemplateApproval({
			templatePort: dependencies.templatePort,
			cacheGateway: dependencies.cacheGateway,
		}),
		deleteTemplate: createDeleteTemplate({
			templatePort: dependencies.templatePort,
			cacheGateway: dependencies.cacheGateway,
		}),
		sendTemplateMessage,
		sendBulkTemplateMessages,
	};
}

export interface TwilioAlertsUseCases {
	listDebuggerEvents: ReturnType<typeof createListDebuggerEvents>;
	getDeliveryStatusSummary: ReturnType<typeof createGetDeliveryStatusSummary>;
}

export interface TwilioAlertsUseCaseDependencies {
	debuggerEventRepository: DebuggerEventRepository;
	webhookLogRepository: WebhookLogRepository;
	clock: Clock;
}

export function createTwilioAlertsUseCases(
	dependencies: TwilioAlertsUseCaseDependencies,
): TwilioAlertsUseCases {
	return {
		listDebuggerEvents: createListDebuggerEvents({
			debuggerEventRepository: dependencies.debuggerEventRepository,
		}),
		getDeliveryStatusSummary: createGetDeliveryStatusSummary({
			webhookLogRepository: dependencies.webhookLogRepository,
			clock: dependencies.clock,
		}),
	};
}
