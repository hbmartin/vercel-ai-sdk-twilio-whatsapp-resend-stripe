import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { UserId } from "@/modules/kernel/domain";
import { PERMISSION_KEYS, validatePaginationParams } from "../../domain";
import { chatOwnerCachePolicy } from "../cache/chat-owner-cache-policy";
import type {
	AdminMessagesRepository,
	ListUsersWithChatsResult,
	UserWithChatStats,
} from "../ports/admin-messages-repository";
import type { createAssertPermission } from "./assert-permission";

export namespace ListUsersWithMessages {
	export interface Params {
		actorUserId: UserId;
		page: number;
		limit: number;
	}
}

export interface ListUsersWithMessagesDependencies {
	messagesRepository: AdminMessagesRepository;
	cacheGateway: CacheGateway;
	assertPermission: ReturnType<typeof createAssertPermission>;
}

export function createListUsersWithMessages(
	dependencies: ListUsersWithMessagesDependencies,
) {
	const { messagesRepository, cacheGateway, assertPermission } = dependencies;

	return async function listUsersWithMessages(
		params: ListUsersWithMessages.Params,
	): Promise<ListUsersWithChatsResult> {
		await assertPermission({
			actorUserId: params.actorUserId,
			permissionKey: PERMISSION_KEYS.MESSAGES_READ,
			scope: { scopeType: "global" },
		});

		validatePaginationParams(params.page, params.limit);

		const result = await messagesRepository.listUsersWithChats({
			page: params.page,
			limit: params.limit,
		});

		// Pre-warm cache for navigation paths (fire-and-forget)
		populateChatOwnerCache(cacheGateway, result.users).catch(() => {
			// Intentionally ignored - cache population is best-effort
		});

		return result;
	};
}

async function populateChatOwnerCache(
	cacheGateway: CacheGateway,
	users: UserWithChatStats[],
): Promise<void> {
	await Promise.allSettled(
		users.map((user) =>
			cacheGateway.set(
				chatOwnerCachePolicy,
				{ chatId: user.lastMessageChatId },
				user.user,
			),
		),
	);
}
