import type {
	PermissionKey,
	PermissionScope,
} from "@/modules/admin/domain/permission-types";
import { createAdminPermissionRepository } from "@/modules/admin/infrastructure/drizzle/admin-permission-repository-drizzle";
import { createChatRepository } from "@/modules/chats/infrastructure/drizzle/chat-repository-drizzle";
import { normalizedEmailSchema } from "@/modules/kernel";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import {
	asChatId,
	asMessageId,
	getNameFromEmail,
	type UserId,
	type UserName,
} from "@/modules/kernel/domain";
import { toE164PhoneNumber } from "@/modules/kernel/domain/phone";
import { createDefaultClock } from "@/modules/kernel/infrastructure/default-ports";
import { MESSAGE_SOURCE_VALUES } from "@/modules/messages/domain";
import { createMessageRepository } from "@/modules/messages/infrastructure/drizzle/message-repository-drizzle";
import {
	asExternalRef,
	type ExternalRef,
	type ExternalServiceId,
	externalServiceIdSchema,
} from "@/modules/users/domain/external-service";
import { createUserRepository } from "@/modules/users/infrastructure/drizzle/user-repository-drizzle";
import type { PgliteTestDatabase } from "@/tests/support/pglite-test-db";

export const createUser = async (db: PgliteTestDatabase) => {
	const userRepo = createUserRepository({ db: db.db });
	const email = normalizedEmailSchema.parse(
		`user-${crypto.randomUUID()}@example.com`,
	);
	return userRepo.create({
		kind: "internal",
		name: getNameFromEmail(email),
		email,
		phone: toE164PhoneNumber(
			`+1${Math.floor(Math.random() * 9_000_000_000 + 1_000_000_000)}`,
		),
		hashedPassword: `hashed-${crypto.randomUUID()}`,
	});
};

export const createChat = async (
	db: PgliteTestDatabase,
	userId: UserId,
	clock?: Clock,
) => {
	const chatRepo = createChatRepository({ db: db.db });
	const chatId = asChatId(crypto.randomUUID());
	const effectiveClock = clock ?? createDefaultClock();
	const { chat } = await chatRepo.saveOrGetExisting({
		id: chatId,
		userId,
		title: "Test chat",
		messageSid: null,
		createdAt: effectiveClock.now(),
	});
	return chat.id;
};

export const createMessage = async (
	db: PgliteTestDatabase,
	chatId: ReturnType<typeof asChatId>,
	createdAt?: Date,
) => {
	const messageRepo = createMessageRepository({ db: db.db });
	const messageId = crypto.randomUUID();
	await messageRepo.save({
		messages: [
			{
				id: asMessageId(messageId),
				chatId,
				role: "assistant",
				source: MESSAGE_SOURCE_VALUES.ai,
				parts: [{ type: "text", text: "Test message" }],
				attachments: [],
				metadata: null,
				createdAt: createdAt ?? new Date(),
			},
		],
	});
	return messageId;
};

export const createExternalUser = async (
	db: PgliteTestDatabase,
	overrides?: {
		externalSource?: ExternalServiceId;
		externalRef?: ExternalRef;
		name?: UserName;
	},
) => {
	const userRepo = createUserRepository({ db: db.db });
	const email = normalizedEmailSchema.parse(
		`ext-${crypto.randomUUID()}@example.com`,
	);
	return userRepo.create({
		kind: "external",
		name: overrides?.name ?? getNameFromEmail(email),
		email,
		phone: toE164PhoneNumber(
			`+1${Math.floor(Math.random() * 9_000_000_000 + 1_000_000_000)}`,
		),
		lastExternalVerificationAt: new Date(),
		externalSource:
			overrides?.externalSource ?? externalServiceIdSchema.parse("attio"),
		externalRef: overrides?.externalRef ?? asExternalRef(crypto.randomUUID()),
	});
};

export const grantAdminPermission = async (
	db: PgliteTestDatabase,
	params: {
		userId: UserId;
		permissionKey: PermissionKey;
		scope?: PermissionScope;
		grantedBy?: UserId;
	},
) => {
	const repo = createAdminPermissionRepository({ db: db.db });
	return repo.grantPermission({
		userId: params.userId,
		permissionKey: params.permissionKey,
		scope: params.scope ?? { scopeType: "global" },
		grantedBy: params.grantedBy,
	});
};
