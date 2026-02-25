import "server-only";

import { getUserUseCases } from "@/app/composition/users";
import {
	type AdminAccessRepository,
	type AdminAuditRepository,
	type AdminMessagesRepository,
	type AdminPermissionRepository,
	type AdminUseCases,
	createAdminUseCases,
} from "@/modules/admin";
import { createAdminAccessRepository } from "@/modules/admin/infrastructure/drizzle/admin-access-repository-drizzle";
import { createAdminAuditRepository } from "@/modules/admin/infrastructure/drizzle/admin-audit-repository-drizzle";
import { createAdminMessagesRepository } from "@/modules/admin/infrastructure/drizzle/admin-messages-repository-drizzle";
import { createAdminPermissionRepository } from "@/modules/admin/infrastructure/drizzle/admin-permission-repository-drizzle";
import type { ChatRepository } from "@/modules/chats";
import { createChatRepository } from "@/modules/chats/infrastructure/drizzle/chat-repository-drizzle";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import { createCacheGateway } from "@/modules/kernel/infrastructure/cache";
import type { MessageRepository } from "@/modules/messages";
import { createMessageRepository } from "@/modules/messages/infrastructure/drizzle/message-repository-drizzle";
import type { NotificationGateway } from "@/modules/notifications";
import type { WhatsAppMessenger } from "@/modules/whatsapp";
import type { TwilioConfig } from "@/modules/whatsapp/config";
import { getTwilioConfig } from "@/modules/whatsapp/config";
import { createWhatsAppMessenger } from "@/modules/whatsapp/infrastructure/twilio/whatsapp-messenger";
import { getDefaultClock } from "./clock";
import { getDefaultIdGenerator } from "./id-generator";
import { getNotificationGateway } from "./notifications";
import { getObservability } from "./observability";
import { createCachedFactory } from "./shared/singleton";

export interface AdminUseCaseOverrides {
	accessRepository?: AdminAccessRepository;
	permissionRepository?: AdminPermissionRepository;
	auditRepository?: AdminAuditRepository;
	messagesRepository?: AdminMessagesRepository;
	chatRepository?: ChatRepository;
	messageRepository?: MessageRepository;
	cacheGateway?: CacheGateway;
	clock?: Clock;
	idGenerator?: IdGenerator;
	messenger?: WhatsAppMessenger;
	notificationGateway?: NotificationGateway;
	twilioConfig?: Pick<TwilioConfig, "whatsappFrom">;
	getUserById?: ReturnType<typeof getUserUseCases>["getUserById"];
}

interface AdminRepositoryDefaults {
	accessRepository: AdminAccessRepository;
	permissionRepository: AdminPermissionRepository;
	auditRepository: AdminAuditRepository;
	messagesRepository: AdminMessagesRepository;
	chatRepository: ChatRepository;
	messageRepository: MessageRepository;
}

interface AdminServiceDefaults {
	cacheGateway: CacheGateway;
	idGenerator: IdGenerator;
	messenger: WhatsAppMessenger;
	notificationGateway: NotificationGateway;
}

function resolveAdminRepositories(
	overrides: AdminUseCaseOverrides,
): AdminRepositoryDefaults {
	const observability = getObservability();

	return {
		accessRepository:
			overrides.accessRepository ??
			createAdminAccessRepository({
				logger: observability.createLogger("admin.access.repository"),
			}),
		permissionRepository:
			overrides.permissionRepository ??
			createAdminPermissionRepository({
				logger: observability.createLogger("admin.permissions.repository"),
			}),
		auditRepository:
			overrides.auditRepository ??
			createAdminAuditRepository({
				logger: observability.createLogger("admin.audit.repository"),
			}),
		messagesRepository:
			overrides.messagesRepository ??
			createAdminMessagesRepository({
				logger: observability.createLogger("admin.messages.repository"),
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
	};
}

function resolveAdminServices(
	overrides: AdminUseCaseOverrides,
	clock: Clock,
): AdminServiceDefaults {
	return {
		cacheGateway: overrides.cacheGateway ?? createCacheGateway(),
		idGenerator: overrides.idGenerator ?? getDefaultIdGenerator(),
		messenger: overrides.messenger ?? createWhatsAppMessenger({ clock }),
		notificationGateway:
			overrides.notificationGateway ?? getNotificationGateway(),
	};
}

function createAdminUseCasesWithDefaults(
	overrides: AdminUseCaseOverrides = {},
): AdminUseCases {
	const clock = overrides.clock ?? getDefaultClock();
	const twilioConfig = overrides.twilioConfig ?? getTwilioConfig();
	const userUseCases = getUserUseCases();
	const repositories = resolveAdminRepositories(overrides);
	const services = resolveAdminServices(overrides, clock);

	return createAdminUseCases({
		...repositories,
		...services,
		clock,
		twilioConfig: { whatsappFrom: twilioConfig.whatsappFrom },
		getUserById: overrides.getUserById ?? userUseCases.getUserById,
	});
}

export const getAdminUseCases = createCachedFactory<
	AdminUseCases,
	AdminUseCaseOverrides
>(createAdminUseCasesWithDefaults);
