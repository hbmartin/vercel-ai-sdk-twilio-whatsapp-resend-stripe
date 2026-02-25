import type { NormalizedEmail } from "@/modules/kernel";
import type { CachePolicy } from "@/modules/kernel/application/ports/cache-policy";
import { type User, userSchema } from "../../domain";

export interface UserByEmailCacheParams {
	email: NormalizedEmail;
}

export const userByEmailCachePolicy: CachePolicy<UserByEmailCacheParams, User> =
	{
		name: "users.by_email",
		ttlSeconds: 300,
		buildKey: (params) => `users:email:${encodeURIComponent(params.email)}`,
		schema: userSchema,
		shouldCache: (value) => value !== null,
	};
