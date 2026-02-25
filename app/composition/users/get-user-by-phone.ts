import "server-only";

import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import { createCacheGateway } from "@/modules/kernel/infrastructure/cache";
import type { UserRepository } from "@/modules/users";
import { createGetUserByPhone } from "@/modules/users";
import { createUserRepository } from "@/modules/users/infrastructure/drizzle/user-repository-drizzle";
import { createCachedFactory } from "../shared/singleton";

export interface GetUserByPhoneOverrides {
	userRepository?: UserRepository;
	cacheGateway?: CacheGateway;
}

function createGetUserByPhoneWithDefaults(
	overrides: GetUserByPhoneOverrides = {},
): ReturnType<typeof createGetUserByPhone> {
	return createGetUserByPhone({
		userRepository: overrides.userRepository ?? createUserRepository(),
		cacheGateway: overrides.cacheGateway ?? createCacheGateway(),
	});
}

export const getGetUserByPhone = createCachedFactory(
	createGetUserByPhoneWithDefaults,
);
