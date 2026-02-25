import { z } from "zod";
import type { CachePolicy } from "@/modules/kernel/application/ports/cache-policy";
import type { ExternalRef, ExternalServiceId, User } from "../../domain";
import { userSchema } from "../../domain";

export interface UserByExternalRefCacheParams {
	externalSource: ExternalServiceId;
	externalRef: ExternalRef;
}

export interface UserByExternalRefCacheMiss {
	type: "miss";
}

export type UserByExternalRefCacheValue = User | UserByExternalRefCacheMiss;

export const userByExternalRefCacheMissSchema = z
	.object({
		type: z.literal("miss"),
	})
	.strict();

export const userByExternalRefCacheValueSchema = z.union([
	userSchema,
	userByExternalRefCacheMissSchema,
]);

export const userByExternalRefCacheMissValue: UserByExternalRefCacheMiss = {
	type: "miss",
};

export const userByExternalRefCachePolicy: CachePolicy<
	UserByExternalRefCacheParams,
	UserByExternalRefCacheValue
> = {
	name: "users.by_external_ref",
	ttlSeconds: 300,
	buildKey: (params) =>
		`users:external_ref:${encodeURIComponent(params.externalSource)}:${encodeURIComponent(params.externalRef)}`,
	schema: userByExternalRefCacheValueSchema,
	shouldCache: (value) => value !== null,
};
