import type { CachePolicy } from "@/modules/kernel/application/ports/cache-policy";
import type { E164PhoneNumber } from "@/modules/kernel/domain";
import { type User, userSchema } from "../../domain";

export interface UserByPhoneCacheParams {
	phone: E164PhoneNumber;
}

export const userByPhoneCachePolicy: CachePolicy<UserByPhoneCacheParams, User> =
	{
		name: "users.by_phone",
		ttlSeconds: 300,
		buildKey: (params) => `users:phone:${encodeURIComponent(params.phone)}`,
		schema: userSchema,
		shouldCache: (value) => value !== null,
	};
