import { AdminOverride } from "@/modules/admin/domain";
import type { CachePolicy } from "@/modules/kernel/application/ports/cache-policy";
import type { ChatId } from "@/modules/kernel/domain";

export interface AdminOverrideCacheParams {
	chatId: ChatId;
}

/** Type alias for backwards compatibility in tests */
export type AdminOverrideState = AdminOverride.State;

export const adminOverrideCachePolicy: CachePolicy<
	AdminOverrideCacheParams,
	AdminOverride.State
> = {
	name: "admin-override",
	ttlSeconds: 3600,
	buildKey: (params) => `admin:override:${params.chatId}`,
	schema: AdminOverride.StateSchema,
	shouldCache: (value) => value !== null,
};
