import "server-only";

import { adminOverrideCachePolicy } from "@/modules/admin";
import { myProvider } from "@/modules/ai/config/providers";
import { getAiConfig } from "@/modules/ai/config/server";
import { getPromptConfig } from "@/modules/ai/infrastructure/edge-config";
import type { ChatRepository } from "@/modules/chats";
import { createChatRepository } from "@/modules/chats/infrastructure/drizzle/chat-repository-drizzle";
import type { EventsUseCases } from "@/modules/events";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { EdgeConfigPort } from "@/modules/kernel/application/ports/edge-config";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import type { E164PhoneNumber } from "@/modules/kernel/domain";
import { createCacheGateway } from "@/modules/kernel/infrastructure/cache";
import { db } from "@/modules/kernel/infrastructure/db";
import type { Observability } from "@/modules/kernel/observability";
import type { MessageRepository } from "@/modules/messages";
import { createMessageRepository } from "@/modules/messages/infrastructure/drizzle/message-repository-drizzle";
import {
	createCompleteOnboarding,
	type User,
	type UserRepository,
} from "@/modules/users";
import { createUserRepository } from "@/modules/users/infrastructure/drizzle/user-repository-drizzle";
import type { WebhookLogRepository } from "@/modules/webhooks";
import { createWebhookLogRepository } from "@/modules/webhooks/infrastructure/drizzle/webhook-log-repository-drizzle";
import type {
	WhatsAppAiResponder,
	WhatsAppLogger,
	WhatsAppMessenger,
	WhatsAppUseCaseDependencies,
} from "@/modules/whatsapp";
import { getDemoConfig } from "@/modules/whatsapp/config/demo";
import type { WhatsAppAiResponderDependencies } from "@/modules/whatsapp/infrastructure/ai/whatsapp-ai-responder";
import { createWhatsAppAiResponder } from "@/modules/whatsapp/infrastructure/ai/whatsapp-ai-responder";
import { createWhatsAppTransactionRunner } from "@/modules/whatsapp/infrastructure/drizzle/whatsapp-transaction-runner";
import { createWhatsAppMessenger } from "@/modules/whatsapp/infrastructure/twilio/whatsapp-messenger";
import { createWhatsAppLogger } from "@/modules/whatsapp/infrastructure/whatsapp-logger";
import { getDefaultClock } from "./clock";
import { getConsentWorkflowUseCases } from "./consent-workflows";
import { getEventsUseCases } from "./events";
import { getExternalUserUseCases } from "./external-users";
import { getDefaultIdGenerator } from "./id-generator";
import { getIntroductionsUseCases } from "./introductions";
import { getMembershipUseCasesIfConfigured } from "./memberships";
import { getObservability } from "./observability";
import { createCachedFactory } from "./shared/singleton";

export interface WhatsAppCoreDefaults {
	clock: Clock;
	chatRepository: ChatRepository;
	messageRepository: MessageRepository;
	webhookLogRepository: WebhookLogRepository;
	userRepository: UserRepository;
	edgeConfig: EdgeConfigPort;
	observability: Observability;
}

export interface WhatsAppWebhookDepsOverrides {
	getUserByPhone?: (params: { phone: E164PhoneNumber }) => Promise<User | null>;
	eventsUseCases?: Pick<EventsUseCases, "listUpcomingEvents" | "rsvpToEvent">;
	chatRepository?: ChatRepository;
	messageRepository?: MessageRepository;
	webhookLogRepository?: WebhookLogRepository;
	aiResponder?: WhatsAppAiResponder;
	messenger?: WhatsAppMessenger;
	logger?: WhatsAppLogger;
	transactionRunner?: WhatsAppUseCaseDependencies["transactionRunner"];
	clock?: Clock;
	idGenerator?: IdGenerator;
	cacheGateway?: CacheGateway;
	getAdminOverrideForChat?: WhatsAppUseCaseDependencies["getAdminOverrideForChat"];
	edgeConfig?: EdgeConfigPort;
	userRepository?: UserRepository;
	completeOnboarding?: WhatsAppAiResponderDependencies["completeOnboarding"];
	resolveEnrichedFields?: WhatsAppAiResponderDependencies["resolveEnrichedFields"];
	requestIntroduction?: WhatsAppAiResponderDependencies["requestIntroduction"];
	respondToConsentRequest?: WhatsAppAiResponderDependencies["respondToConsentRequest"];
	confirmConnection?: WhatsAppAiResponderDependencies["confirmConnection"];
	submitIntroFeedback?: WhatsAppAiResponderDependencies["submitIntroFeedback"];
	isDemoPhoneNumber?: WhatsAppAiResponderDependencies["isDemoPhoneNumber"];
}

export type WhatsAppWebhookDeps = Omit<
	WhatsAppUseCaseDependencies,
	"triggerMediaMigration"
>;

export function resolveCore(
	overrides: WhatsAppWebhookDepsOverrides,
): WhatsAppCoreDefaults {
	const observability = getObservability();

	return {
		clock: overrides.clock ?? getDefaultClock(),
		webhookLogRepository:
			overrides.webhookLogRepository ??
			createWebhookLogRepository({
				logger: observability.createLogger("webhooks.repository"),
			}),
		chatRepository:
			overrides.chatRepository ??
			createChatRepository({
				logger: observability.createLogger("chats.repository"),
			}),
		messageRepository:
			overrides.messageRepository ??
			createMessageRepository({
				logger: observability.createLogger("messages.repository"),
			}),
		userRepository:
			overrides.userRepository ??
			createUserRepository({
				logger: observability.createLogger("users.repository"),
			}),
		edgeConfig: overrides.edgeConfig ?? getPromptConfig(),
		observability,
	};
}

function createEnrichedFieldsResolver(
	getEnrichedProfile:
		| ReturnType<typeof getExternalUserUseCases>["getEnrichedProfile"]
		| undefined,
	observability: Observability,
): WhatsAppAiResponderDependencies["resolveEnrichedFields"] {
	if (!getEnrichedProfile) {
		return (user) => {
			observability.log("resolveEnrichedFields", "info", {
				event: "resolveEnrichedFields.not_configured",
				details: { user: user.id },
			});
			return Promise.resolve(undefined);
		};
	}

	return async (user) => {
		if (user.kind !== "external") {
			return undefined;
		}
		try {
			const enriched = await getEnrichedProfile({
				externalRef: user.externalRef,
			});
			return enriched ?? undefined;
		} catch (error) {
			observability.log("resolveEnrichedFields", "error", {
				event: "resolveEnrichedFields.error",
				details: {
					user: user.id,
					error: error instanceof Error ? error.message : String(error),
				},
			});
			return undefined;
		}
	};
}

export function createDefaultAiResponder(
	core: WhatsAppCoreDefaults,
	overrides: Pick<
		WhatsAppWebhookDepsOverrides,
		| "eventsUseCases"
		| "completeOnboarding"
		| "resolveEnrichedFields"
		| "requestIntroduction"
		| "respondToConsentRequest"
		| "confirmConnection"
		| "submitIntroFeedback"
		| "isDemoPhoneNumber"
	>,
	membershipUseCases: ReturnType<typeof getMembershipUseCasesIfConfigured>,
): WhatsAppAiResponder {
	const eventsUseCases = overrides.eventsUseCases ?? getEventsUseCases();
	const consentWorkflowUseCases = getConsentWorkflowUseCases();
	return createWhatsAppAiResponder({
		languageModel: myProvider.languageModel(getAiConfig().whatsappChatModel),
		clock: core.clock,
		edgeConfig: core.edgeConfig,
		isDemoPhoneNumber:
			overrides.isDemoPhoneNumber ?? getDemoConfig().isDemoPhoneNumber,
		webhookLogRepository: core.webhookLogRepository,
		getPaymentLink: membershipUseCases?.getPaymentLink,
		listUpcomingEvents: eventsUseCases.listUpcomingEvents,
		rsvpToEvent: eventsUseCases.rsvpToEvent,
		requestIntroduction:
			overrides.requestIntroduction ??
			getIntroductionsUseCases().requestIntroduction,
		lookupIntroRequests: consentWorkflowUseCases.lookupIntroRequestsForUser,
		checkConsentStatus: consentWorkflowUseCases.checkConsentWorkflowStatus,
		respondToConsentRequest:
			overrides.respondToConsentRequest ??
			(({ userId, response }) =>
				consentWorkflowUseCases.recordConsentResponse({
					candidateUserId: userId,
					response,
					responseChannel: "whatsapp",
				})),
		confirmConnection:
			overrides.confirmConnection ?? consentWorkflowUseCases.confirmConnection,
		submitIntroFeedback:
			overrides.submitIntroFeedback ?? consentWorkflowUseCases.recordFeedback,
		completeOnboarding:
			overrides.completeOnboarding ??
			createCompleteOnboarding({
				userRepository: core.userRepository,
				clock: core.clock,
				logger: core.observability.createLogger("users.complete-onboarding"),
				paymentLinkProvider: {
					fetchPaymentLinkUrl: (userId) => {
						if (!membershipUseCases?.getPaymentLink) {
							return Promise.resolve({
								status: "failure" as const,
								error: "Memberships not configured",
							});
						}
						return membershipUseCases.getPaymentLink({ userId });
					},
				},
			}),
		resolveEnrichedFields:
			overrides.resolveEnrichedFields ??
			createEnrichedFieldsResolver(
				getExternalUserUseCases().getEnrichedProfile,
				core.observability,
			),
	});
}

function createWhatsAppWebhookDepsWithDefaults(
	overrides: WhatsAppWebhookDepsOverrides = {},
): WhatsAppWebhookDeps {
	const observability = getObservability();
	const core = resolveCore(overrides);
	const cacheGateway = overrides.cacheGateway ?? createCacheGateway();
	const messenger =
		overrides.messenger ?? createWhatsAppMessenger({ clock: core.clock });
	let membershipUseCases: ReturnType<typeof getMembershipUseCasesIfConfigured> =
		null;
	try {
		membershipUseCases = getMembershipUseCasesIfConfigured({
			whatsappMessenger: messenger,
		});
	} catch (error) {
		observability.log("whatsapp.composition", "warn", {
			event: "whatsapp.composition.membership_unavailable",
			error: error instanceof Error ? error.message : String(error),
		});
	}

	const aiResponder =
		overrides.aiResponder ??
		createDefaultAiResponder(core, overrides, membershipUseCases);

	const getAdminOverrideForChat =
		overrides.getAdminOverrideForChat ??
		((params) => cacheGateway.get(adminOverrideCachePolicy, params));
	const getUserByPhone =
		overrides.getUserByPhone ?? getExternalUserUseCases().resolveUserByPhone;
	const logger = overrides.logger ?? createWhatsAppLogger();
	const transactionRunner =
		overrides.transactionRunner ??
		createWhatsAppTransactionRunner({
			db,
			createChatRepository: (params) =>
				createChatRepository({
					...params,
					logger: observability.createLogger("chats.repository"),
				}),
			createMessageRepository: (params) =>
				createMessageRepository({
					...params,
					logger: observability.createLogger("messages.repository"),
				}),
		});
	const idGenerator = overrides.idGenerator ?? getDefaultIdGenerator();

	const consentWorkflowUseCases = getConsentWorkflowUseCases();

	return {
		getUserByPhone,
		messageRepository: core.messageRepository,
		webhookLogRepository: core.webhookLogRepository,
		aiResponder,
		messenger,
		logger,
		transactionRunner,
		clock: core.clock,
		idGenerator,
		getAdminOverrideForChat,
		inboundMessageInterceptor: consentWorkflowUseCases.consentButtonInterceptor,
	};
}

export function createWhatsAppWebhookDeps(
	overrides: WhatsAppWebhookDepsOverrides = {},
): WhatsAppWebhookDeps {
	return createWhatsAppWebhookDepsWithDefaults(overrides);
}

export const getWhatsAppWebhookDeps = createCachedFactory<
	WhatsAppWebhookDeps,
	WhatsAppWebhookDepsOverrides
>(createWhatsAppWebhookDepsWithDefaults);
