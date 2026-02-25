import type { CachePolicy } from "@/modules/kernel/application/ports/cache-policy";
import type { ChatId } from "@/modules/kernel/domain";
import { type User, userSchema } from "@/modules/users";

export interface ChatOwnerCacheParams {
	chatId: ChatId;
}

export const chatOwnerCachePolicy: CachePolicy<ChatOwnerCacheParams, User> = {
	name: "admin.chat_owner",
	ttlSeconds: 300,
	buildKey: (params) => `admin:chat-owner:${params.chatId}`,
	schema: userSchema,
	shouldCache: (value) => value !== null,
};
