import { describe, expect, it, vi } from "vitest";
import type { AdminAccessRepository } from "@/modules/admin/application/ports/admin-access-repository";
import type { AdminAuditRepository } from "@/modules/admin/application/ports/admin-audit-repository";
import type { AdminMessagesRepository } from "@/modules/admin/application/ports/admin-messages-repository";
import type { AdminPermissionRepository } from "@/modules/admin/application/ports/admin-permission-repository";
import type { ChatRepository } from "@/modules/chats/application/ports/chat-repository";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import type { UserId } from "@/modules/kernel/domain";
import type { MessageRepository } from "@/modules/messages/application/ports/message-repository";
import type { NotificationGateway } from "@/modules/notifications/application/ports/notification-gateway";
import type { User } from "@/modules/users";
import type { WhatsAppMessenger } from "@/modules/whatsapp/application/ports/whatsapp-messenger";
import type { TwilioConfig } from "@/modules/whatsapp/config";

const createAccessRepositoryStub = (): AdminAccessRepository => ({
	listAccessUsers: vi.fn(),
});

const createPermissionRepositoryStub = (): AdminPermissionRepository => ({
	listActivePermissionsByUser: vi.fn(),
	grantPermission: vi.fn(),
	revokePermission: vi.fn(),
	revokeIfNotLastHolder: vi.fn(),
	listUsersWithActivePermissions: vi.fn(),
	countActiveHolders: vi.fn(),
});

const createAuditRepositoryStub = (): AdminAuditRepository => ({
	getAuditLog: vi.fn(),
});

const createMessagesRepositoryStub = (): AdminMessagesRepository => ({
	listUsersWithChats: vi.fn(),
	getUserChats: vi.fn(),
	getUserChatMessages: vi.fn(),
	getChatOwner: vi.fn(),
	getChatUserWithLatestInboundWaId: vi.fn(),
});

const createChatRepositoryStub = (): ChatRepository => ({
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

const createMessageRepositoryStub = (): MessageRepository => ({
	save: vi.fn(),
	getByChatId: vi.fn(),
	getById: vi.fn(),
	updateMetadata: vi.fn(),
	getUserMessageCount: vi.fn(),
	getUserMessageCountWithChatMessages: vi.fn(),
	getFailedOutboundMessages: vi.fn(),
	getLatestInboundWaIdByChatId: vi.fn(),
});

const createCacheGatewayStub = (): CacheGateway => ({
	get: vi.fn().mockResolvedValue(null),
	set: vi.fn().mockResolvedValue(undefined),
	delete: vi.fn().mockResolvedValue(undefined),
});

const createClockStub = (): Clock => ({
	now: () => new Date("2024-01-01T00:00:00.000Z"),
});

const createIdGeneratorStub = (): IdGenerator => ({
	generate: vi.fn(() => "id"),
});

const createMessengerStub = (): WhatsAppMessenger => ({
	sendTypingIndicator: vi.fn().mockResolvedValue(undefined),
	sendMessageWithRetry: vi
		.fn()
		.mockResolvedValue({ sid: "sid", status: "sent" }),
	getErrorMetadata: vi.fn(),
});

const createNotificationGatewayStub = (): NotificationGateway => ({
	sendAdminAlert: vi.fn().mockResolvedValue(undefined),
});

const createTwilioConfigStub = (): Pick<TwilioConfig, "whatsappFrom"> => ({
	whatsappFrom: "whatsapp:+15551234567",
});

const createGetUserByIdStub = (): ((params: {
	id: UserId;
}) => Promise<User | undefined>) => vi.fn().mockResolvedValue(undefined);

interface AdminDepsOverrides {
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
	getUserById?: (params: { id: UserId }) => Promise<User | undefined>;
}

interface AdminDeps {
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

const createDeps = (overrides?: AdminDepsOverrides): AdminDeps => ({
	accessRepository: overrides?.accessRepository ?? createAccessRepositoryStub(),
	permissionRepository:
		overrides?.permissionRepository ?? createPermissionRepositoryStub(),
	auditRepository: overrides?.auditRepository ?? createAuditRepositoryStub(),
	messagesRepository:
		overrides?.messagesRepository ?? createMessagesRepositoryStub(),
	chatRepository: overrides?.chatRepository ?? createChatRepositoryStub(),
	messageRepository:
		overrides?.messageRepository ?? createMessageRepositoryStub(),
	cacheGateway: overrides?.cacheGateway ?? createCacheGatewayStub(),
	clock: overrides?.clock ?? createClockStub(),
	idGenerator: overrides?.idGenerator ?? createIdGeneratorStub(),
	messenger: overrides?.messenger ?? createMessengerStub(),
	notificationGateway:
		overrides?.notificationGateway ?? createNotificationGatewayStub(),
	twilioConfig: overrides?.twilioConfig ?? createTwilioConfigStub(),
	getUserById: overrides?.getUserById ?? createGetUserByIdStub(),
});

describe("createAdminUseCases", () => {
	it("returns an object with all expected use case methods", async () => {
		const { createAdminUseCases } = await import("@/modules/admin/factory");
		const useCases = createAdminUseCases(createDeps());

		expect(useCases).toHaveProperty("getActorPermissions");
		expect(useCases).toHaveProperty("assertPermission");
		expect(useCases).toHaveProperty("grantPermissionToUser");
		expect(useCases).toHaveProperty("revokePermissionFromUser");
		expect(useCases).toHaveProperty("listAccessUsers");
		expect(useCases).toHaveProperty("getAdminChatMessages");
		expect(useCases).toHaveProperty("sendAdminWhatsAppMessage");
		expect(useCases).toHaveProperty("notifyAdminOverrideOutcome");

		expect(typeof useCases.getActorPermissions).toBe("function");
		expect(typeof useCases.assertPermission).toBe("function");
		expect(typeof useCases.grantPermissionToUser).toBe("function");
		expect(typeof useCases.revokePermissionFromUser).toBe("function");
		expect(typeof useCases.listAccessUsers).toBe("function");
		expect(typeof useCases.getAdminChatMessages).toBe("function");
		expect(typeof useCases.sendAdminWhatsAppMessage).toBe("function");
		expect(typeof useCases.notifyAdminOverrideOutcome).toBe("function");
	});

	it("accepts custom permissionRepository override", async () => {
		const { createAdminUseCases } = await import("@/modules/admin/factory");
		const customRepo = createPermissionRepositoryStub();

		const useCases = createAdminUseCases(
			createDeps({ permissionRepository: customRepo }),
		);

		expect(useCases).toBeDefined();
		expect(typeof useCases.grantPermissionToUser).toBe("function");
	});

	it("accepts custom cacheGateway override", async () => {
		const { createAdminUseCases } = await import("@/modules/admin/factory");
		const customCacheGateway = createCacheGatewayStub();

		const useCases = createAdminUseCases(
			createDeps({ cacheGateway: customCacheGateway }),
		);

		expect(useCases).toBeDefined();
		expect(typeof useCases.getActorPermissions).toBe("function");
	});
});
