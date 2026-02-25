import { cacheAside } from "@/modules/kernel/application/cache/cache-aside";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { ChatId, UserId } from "@/modules/kernel/domain";
import type { User } from "@/modules/users";
import { PERMISSION_KEYS } from "../../domain";
import { chatOwnerCachePolicy } from "../cache/chat-owner-cache-policy";
import type { AdminMessagesRepository } from "../ports/admin-messages-repository";
import type { createAssertPermission } from "./assert-permission";

export namespace GetChatOwner {
	export interface Params {
		actorUserId: UserId;
		chatId: ChatId;
	}
}

export interface GetChatOwnerDependencies {
	messagesRepository: AdminMessagesRepository;
	cacheGateway: CacheGateway;
	assertPermission: ReturnType<typeof createAssertPermission>;
}

export function createGetChatOwner(deps: GetChatOwnerDependencies) {
	const { messagesRepository, cacheGateway, assertPermission } = deps;

	return async function getChatOwner(
		params: GetChatOwner.Params,
	): Promise<User | null> {
		await assertPermission({
			actorUserId: params.actorUserId,
			permissionKey: PERMISSION_KEYS.MESSAGES_READ,
			scope: { scopeType: "global" },
		});

		return cacheAside({
			cacheGateway,
			policy: chatOwnerCachePolicy,
			params: { chatId: params.chatId },
			loader: async () => messagesRepository.getChatOwner(params.chatId),
		});
	};
}
