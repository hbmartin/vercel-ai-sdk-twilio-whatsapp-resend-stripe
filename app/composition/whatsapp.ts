import "server-only";

import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import { createCacheGateway } from "@/modules/kernel/infrastructure/cache";
import type { Logger } from "@/modules/kernel/observability";
import { authorizeCronRequest } from "@/modules/kernel/transport";
import type { NotificationGateway } from "@/modules/notifications";
import type { WebhookLogRepository } from "@/modules/webhooks";
import { createWebhookLogRepository } from "@/modules/webhooks/infrastructure/drizzle/webhook-log-repository-drizzle";
import {
	type ContentTemplatePort,
	createReconcileDeliveryStatusUseCase,
	createTemplateUseCases,
	createTwilioAlertsUseCases,
	createUpdateDeliveryStatus,
	createWhatsAppUseCases,
	type DebuggerEventRepository,
	type MessageStatusPort,
	type ReconcileDeliveryStatusUseCaseDependencies,
	type TemplateUseCaseDependencies,
	type TemplateUseCases,
	type TwilioAlertsUseCaseDependencies,
	type TwilioAlertsUseCases,
	type WhatsAppLogger,
	type WhatsAppUseCases,
	type WhatsAppWebhookSignatureValidator,
} from "@/modules/whatsapp";
import { getTwilioConfig, type TwilioConfig } from "@/modules/whatsapp/config";
import { createDebuggerEventRepository } from "@/modules/whatsapp/infrastructure/drizzle/debugger-event-repository-drizzle";
import { createDebuggerCallbackHandler } from "@/modules/whatsapp/infrastructure/twilio/debugger-callback-handler";
import { createStatusCallbackHandler } from "@/modules/whatsapp/infrastructure/twilio/status-callback-handler";
import { createContentTemplateAdapter } from "@/modules/whatsapp/infrastructure/twilio/twilio-content-api-adapter";
import { createTwilioMessageStatusAdapter } from "@/modules/whatsapp/infrastructure/twilio/twilio-message-status-adapter";
import { createTwilioWebhookSignatureValidator } from "@/modules/whatsapp/infrastructure/twilio/whatsapp-webhook-validator";
import { createWhatsAppLogger } from "@/modules/whatsapp/infrastructure/whatsapp-logger";
import { createReconcileDeliveryStatusCronEndpoint } from "@/modules/whatsapp/transport/http/reconcile-delivery-status-cron-endpoint";
import {
	createWhatsAppWebhookHandler,
	type WhatsAppWebhookHandlerDependencies,
	type WhatsAppWebhookHandlerParams,
} from "@/modules/whatsapp/transport/http/whatsapp-webhook-handler";
import { getDefaultClock } from "./clock";
import { getNotificationGateway } from "./notifications";
import { getObservability } from "./observability";
import { createCachedFactory } from "./shared/singleton";
import {
	createWhatsAppWebhookDeps,
	type WhatsAppWebhookDepsOverrides,
} from "./whatsapp-webhook-deps";
import type { MigrateMediaUrlsParams } from "./workflows/migrate-media-urls/media-migration";
import { createMediaMigrationTrigger } from "./workflows/migrate-media-urls/media-migration";

export interface WhatsAppUseCaseOverrides extends WhatsAppWebhookDepsOverrides {
	triggerMediaMigration?: (params: MigrateMediaUrlsParams) => Promise<void>;
}

function createWhatsAppUseCasesWithDefaults(
	overrides: WhatsAppUseCaseOverrides = {},
): WhatsAppUseCases {
	const deps = createWhatsAppWebhookDeps(overrides);
	return createWhatsAppUseCases({
		...deps,
		triggerMediaMigration:
			overrides.triggerMediaMigration ?? createMediaMigrationTrigger(),
	});
}

export const getWhatsAppUseCases = createCachedFactory<
	WhatsAppUseCases,
	WhatsAppUseCaseOverrides
>(createWhatsAppUseCasesWithDefaults);

export interface TemplateUseCaseOverrides {
	templatePort?: ContentTemplatePort;
	cacheGateway?: CacheGateway;
	clock?: Clock;
	twilioConfig?: TwilioConfig;
}

function createTemplateUseCasesWithDefaults(
	overrides: TemplateUseCaseOverrides = {},
): TemplateUseCases {
	const dependencies: TemplateUseCaseDependencies = {
		templatePort: overrides.templatePort ?? createContentTemplateAdapter(),
		cacheGateway: overrides.cacheGateway ?? createCacheGateway(),
		clock: overrides.clock ?? getDefaultClock(),
		twilioConfig: overrides.twilioConfig ?? getTwilioConfig(),
	};

	return createTemplateUseCases(dependencies);
}

export const getTemplateUseCases = createCachedFactory<
	TemplateUseCases,
	TemplateUseCaseOverrides
>(createTemplateUseCasesWithDefaults);

export interface TwilioAlertsUseCaseOverrides {
	debuggerEventRepository?: DebuggerEventRepository;
	webhookLogRepository?: WebhookLogRepository;
	clock?: Clock;
}

function createTwilioAlertsUseCasesWithDefaults(
	overrides: TwilioAlertsUseCaseOverrides = {},
): TwilioAlertsUseCases {
	const observability = getObservability();
	const dependencies: TwilioAlertsUseCaseDependencies = {
		debuggerEventRepository:
			overrides.debuggerEventRepository ??
			createDebuggerEventRepository({
				logger: observability.createLogger("twilio.debugger.repository"),
			}),
		webhookLogRepository:
			overrides.webhookLogRepository ??
			createWebhookLogRepository({
				logger: observability.createLogger("webhooks.repository"),
			}),
		clock: overrides.clock ?? getDefaultClock(),
	};

	return createTwilioAlertsUseCases(dependencies);
}

export const getTwilioAlertsUseCases = createCachedFactory<
	TwilioAlertsUseCases,
	TwilioAlertsUseCaseOverrides
>(createTwilioAlertsUseCasesWithDefaults);

export interface ReconcileDeliveryStatusUseCaseOverrides {
	webhookLogRepository?: WebhookLogRepository;
	messageStatusPort?: MessageStatusPort;
	clock?: Clock;
	updateDeliveryStatus?: ReturnType<typeof createUpdateDeliveryStatus>;
}

function createReconcileDeliveryStatusUseCaseWithDefaults(
	overrides: ReconcileDeliveryStatusUseCaseOverrides = {},
) {
	const observability = getObservability();
	const clock = overrides.clock ?? getDefaultClock();
	const webhookLogRepository =
		overrides.webhookLogRepository ??
		createWebhookLogRepository({
			logger: observability.createLogger("webhooks.repository"),
		});

	const dependencies: ReconcileDeliveryStatusUseCaseDependencies = {
		webhookLogRepository,
		messageStatusPort:
			overrides.messageStatusPort ?? createTwilioMessageStatusAdapter(),
		clock,
		updateDeliveryStatus:
			overrides.updateDeliveryStatus ??
			createUpdateDeliveryStatus({ webhookLogRepository, clock }),
	};

	return createReconcileDeliveryStatusUseCase(dependencies);
}

export const getReconcileDeliveryStatusUseCase = createCachedFactory<
	ReturnType<typeof createReconcileDeliveryStatusUseCase>,
	ReconcileDeliveryStatusUseCaseOverrides
>(createReconcileDeliveryStatusUseCaseWithDefaults);

export interface WhatsAppWebhookHandlerOverrides
	extends Partial<WhatsAppWebhookHandlerDependencies> {
	createUseCases?: () => WhatsAppUseCases;
	signatureValidator?: WhatsAppWebhookSignatureValidator;
	logger?: WhatsAppLogger;
	getTwilioConfig?: () => TwilioConfig;
	clock?: Clock;
}

function createWhatsAppWebhookHandlerWithDefaults(
	overrides: WhatsAppWebhookHandlerOverrides = {},
): (params: WhatsAppWebhookHandlerParams) => Promise<Response> {
	return createWhatsAppWebhookHandler({
		createUseCases: overrides.createUseCases ?? (() => getWhatsAppUseCases()),
		signatureValidator:
			overrides.signatureValidator ?? createTwilioWebhookSignatureValidator(),
		logger: overrides.logger ?? createWhatsAppLogger(),
		getTwilioConfig: overrides.getTwilioConfig ?? getTwilioConfig,
		clock: overrides.clock ?? getDefaultClock(),
	});
}

export const getWhatsAppWebhookHandler = createCachedFactory<
	(params: WhatsAppWebhookHandlerParams) => Promise<Response>,
	WhatsAppWebhookHandlerOverrides
>(createWhatsAppWebhookHandlerWithDefaults);

export interface StatusCallbackHandlerOverrides {
	signatureValidator?: WhatsAppWebhookSignatureValidator;
	logger?: WhatsAppLogger;
	updateDeliveryStatus?: ReturnType<typeof createUpdateDeliveryStatus>;
	webhookLogRepository?: WebhookLogRepository;
	clock?: Clock;
}

function createStatusCallbackHandlerWithDefaults(
	overrides: StatusCallbackHandlerOverrides = {},
) {
	const observability = getObservability();
	const clock = overrides.clock ?? getDefaultClock();
	const webhookLogRepository =
		overrides.webhookLogRepository ??
		createWebhookLogRepository({
			logger: observability.createLogger("webhooks.repository"),
		});

	const updateDeliveryStatus =
		overrides.updateDeliveryStatus ??
		createUpdateDeliveryStatus({ webhookLogRepository, clock });

	return createStatusCallbackHandler({
		signatureValidator:
			overrides.signatureValidator ?? createTwilioWebhookSignatureValidator(),
		logger: overrides.logger ?? createWhatsAppLogger(),
		updateDeliveryStatus,
	});
}

export const getStatusCallbackHandler = createCachedFactory<
	ReturnType<typeof createStatusCallbackHandler>,
	StatusCallbackHandlerOverrides
>(createStatusCallbackHandlerWithDefaults);

export interface DebuggerCallbackHandlerOverrides {
	signatureValidator?: WhatsAppWebhookSignatureValidator;
	logger?: WhatsAppLogger;
	notificationGateway?: NotificationGateway;
	debuggerEventRepository?: DebuggerEventRepository;
	clock?: Clock;
}

function createDebuggerCallbackHandlerWithDefaults(
	overrides: DebuggerCallbackHandlerOverrides = {},
) {
	const observability = getObservability();
	return createDebuggerCallbackHandler({
		signatureValidator:
			overrides.signatureValidator ?? createTwilioWebhookSignatureValidator(),
		logger: overrides.logger ?? createWhatsAppLogger(),
		notificationGateway:
			overrides.notificationGateway ?? getNotificationGateway(),
		debuggerEventRepository:
			overrides.debuggerEventRepository ??
			createDebuggerEventRepository({
				logger: observability.createLogger("twilio.debugger.repository"),
			}),
		clock: overrides.clock ?? getDefaultClock(),
	});
}

export const getDebuggerCallbackHandler = createCachedFactory<
	ReturnType<typeof createDebuggerCallbackHandler>,
	DebuggerCallbackHandlerOverrides
>(createDebuggerCallbackHandlerWithDefaults);

export interface ReconcileDeliveryStatusCronOverrides {
	reconcileDeliveryStatus?: ReturnType<
		typeof getReconcileDeliveryStatusUseCase
	>;
	authorizeCronRequest?: typeof authorizeCronRequest;
	logger?: Logger;
}

function createReconcileDeliveryStatusCronEndpointWithDefaults(
	overrides: ReconcileDeliveryStatusCronOverrides = {},
) {
	return createReconcileDeliveryStatusCronEndpoint({
		reconcileDeliveryStatus:
			overrides.reconcileDeliveryStatus ?? getReconcileDeliveryStatusUseCase(),
		authorizeCronRequest:
			overrides.authorizeCronRequest ?? authorizeCronRequest,
		logger: overrides.logger,
	});
}

export const getReconcileDeliveryStatusCronEndpoint = createCachedFactory(
	createReconcileDeliveryStatusCronEndpointWithDefaults,
);
