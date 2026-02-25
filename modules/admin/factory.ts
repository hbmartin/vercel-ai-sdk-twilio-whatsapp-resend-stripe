import type { ChatRepository } from "@/modules/chats";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import type { UserId } from "@/modules/kernel/domain";
import type { MessageRepository } from "@/modules/messages";
import type { NotificationGateway } from "@/modules/notifications";
import type { User } from "@/modules/users";
import type { TwilioConfig, WhatsAppMessenger } from "@/modules/whatsapp";
import { createAdminPermissionCacheManager } from "./application/cache/admin-permissions-cache-manager";
import type { AdminAccessRepository } from "./application/ports/admin-access-repository";
import type { AdminAuditRepository } from "./application/ports/admin-audit-repository";
import type { AdminMessagesRepository } from "./application/ports/admin-messages-repository";
import type { AdminPermissionRepository } from "./application/ports/admin-permission-repository";
import { createAcquireAdminOverride } from "./application/use-cases/acquire-admin-override";
import { createAssertPermission } from "./application/use-cases/assert-permission";
import { createCheckAdminOverrideActive } from "./application/use-cases/check-admin-override-active";
import { createGetActorPermissions } from "./application/use-cases/get-actor-permissions";
import { createGetAdminChatMessages } from "./application/use-cases/get-admin-chat-messages";
import { createGetAdminOverrideStatus } from "./application/use-cases/get-admin-override-status";
import { createGetAuditLog } from "./application/use-cases/get-audit-log";
import { createGetChatOwner } from "./application/use-cases/get-chat-owner";
import { createGetUserChatMessages } from "./application/use-cases/get-user-chat-messages";
import { createGetUserChats } from "./application/use-cases/get-user-chats";
import { createGrantPermissionToUser } from "./application/use-cases/grant-permission-to-user";
import { createListAccessUsers } from "./application/use-cases/list-access-users";
import { createListUsersWithMessages } from "./application/use-cases/list-users-with-messages";
import { createNotifyAdminOverrideOutcome } from "./application/use-cases/notify-admin-override-outcome";
import { createReleaseAdminOverride } from "./application/use-cases/release-admin-override";
import { createRevokePermissionFromUser } from "./application/use-cases/revoke-permission-from-user";
import { createSendAdminWhatsAppMessage } from "./application/use-cases/send-admin-whatsapp-message";
import { createUpdateUserPermissions } from "./application/use-cases/update-user-permissions";

export interface AdminUseCases {
	getActorPermissions: ReturnType<typeof createGetActorPermissions>;
	assertPermission: ReturnType<typeof createAssertPermission>;
	grantPermissionToUser: ReturnType<typeof createGrantPermissionToUser>;
	revokePermissionFromUser: ReturnType<typeof createRevokePermissionFromUser>;
	updateUserPermissions: ReturnType<typeof createUpdateUserPermissions>;
	listAccessUsers: ReturnType<typeof createListAccessUsers>;
	getAuditLog: ReturnType<typeof createGetAuditLog>;
	listUsersWithMessages: ReturnType<typeof createListUsersWithMessages>;
	getUserChats: ReturnType<typeof createGetUserChats>;
	getUserChatMessages: ReturnType<typeof createGetUserChatMessages>;
	getChatOwner: ReturnType<typeof createGetChatOwner>;
	acquireAdminOverride: ReturnType<typeof createAcquireAdminOverride>;
	releaseAdminOverride: ReturnType<typeof createReleaseAdminOverride>;
	getAdminOverrideStatus: ReturnType<typeof createGetAdminOverrideStatus>;
	checkAdminOverrideActive: ReturnType<typeof createCheckAdminOverrideActive>;
	getAdminChatMessages: ReturnType<typeof createGetAdminChatMessages>;
	sendAdminWhatsAppMessage: ReturnType<typeof createSendAdminWhatsAppMessage>;
	notifyAdminOverrideOutcome: ReturnType<
		typeof createNotifyAdminOverrideOutcome
	>;
}

export interface AdminUseCaseDependencies {
	accessRepository: AdminAccessRepository;
	permissionRepository: AdminPermissionRepository;
	auditRepository: AdminAuditRepository;
	messagesRepository: AdminMessagesRepository;
	chatRepository: ChatRepository;
	messageRepository: MessageRepository;
	cacheGateway: CacheGateway;
	clock: Clock;
	idGenerator: IdGenerator;
	messenger: WhatsAppMessenger;
	notificationGateway: NotificationGateway;
	twilioConfig: Pick<TwilioConfig, "whatsappFrom">;
	getUserById: (params: { id: UserId }) => Promise<User | undefined>;
}

export function createAdminUseCases(
	dependencies: AdminUseCaseDependencies,
): AdminUseCases {
	const {
		accessRepository,
		permissionRepository,
		auditRepository,
		messagesRepository,
		chatRepository,
		messageRepository,
		cacheGateway,
		clock,
		idGenerator,
		messenger,
		notificationGateway,
		twilioConfig,
		getUserById,
	} = dependencies;
	const cacheManager = createAdminPermissionCacheManager({ cacheGateway });

	const getActorPermissions = createGetActorPermissions({
		permissionRepository,
		cacheGateway,
	});
	const assertPermission = createAssertPermission({ getActorPermissions });
	const getAdminOverrideStatus = createGetAdminOverrideStatus({
		cacheGateway,
		assertPermission,
	});

	return {
		getActorPermissions,
		assertPermission,
		grantPermissionToUser: createGrantPermissionToUser({
			permissionRepository,
			cacheManager,
			assertPermission,
			getUserById,
		}),
		revokePermissionFromUser: createRevokePermissionFromUser({
			permissionRepository,
			cacheManager,
			assertPermission,
		}),
		updateUserPermissions: createUpdateUserPermissions({
			permissionRepository,
			cacheManager,
			assertPermission,
			getUserById,
		}),
		listAccessUsers: createListAccessUsers({
			accessRepository,
			assertPermission,
		}),
		getAuditLog: createGetAuditLog({
			auditRepository,
			assertPermission,
		}),
		listUsersWithMessages: createListUsersWithMessages({
			messagesRepository,
			cacheGateway,
			assertPermission,
		}),
		getUserChats: createGetUserChats({
			messagesRepository,
			assertPermission,
		}),
		getUserChatMessages: createGetUserChatMessages({
			messagesRepository,
			assertPermission,
		}),
		getChatOwner: createGetChatOwner({
			messagesRepository,
			cacheGateway,
			assertPermission,
		}),
		acquireAdminOverride: createAcquireAdminOverride({
			cacheGateway,
			clock,
			assertPermission,
		}),
		releaseAdminOverride: createReleaseAdminOverride({
			cacheGateway,
			assertPermission,
		}),
		getAdminOverrideStatus,
		checkAdminOverrideActive: createCheckAdminOverrideActive({ cacheGateway }),
		getAdminChatMessages: createGetAdminChatMessages({
			chatRepository,
			assertPermission,
		}),
		sendAdminWhatsAppMessage: createSendAdminWhatsAppMessage({
			messagesRepository,
			messageRepository,
			getAdminOverrideStatus,
			assertPermission,
			messenger,
			twilioConfig,
			clock,
			idGenerator,
		}),
		notifyAdminOverrideOutcome: createNotifyAdminOverrideOutcome({
			notificationGateway,
		}),
	};
}
