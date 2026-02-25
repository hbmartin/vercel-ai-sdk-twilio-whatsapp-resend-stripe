import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import { createLogger } from "@/modules/kernel/observability";
import { type User, userSchema } from "../../domain";
import {
	type UserByExternalRefCacheParams,
	type UserByExternalRefCacheValue,
	userByExternalRefCacheMissSchema,
	userByExternalRefCacheMissValue,
	userByExternalRefCachePolicy,
} from "../cache/user-by-external-ref-cache-policy";
import type { UserRepository } from "../ports/user-repository";

export namespace GetUserByExternalRef {
	export interface Params extends UserByExternalRefCacheParams {}
}

export interface GetUserByExternalRefDependencies {
	userRepository: UserRepository;
	cacheGateway: CacheGateway;
}

const logger = createLogger("users.get_user_by_external_ref");

type CachedUserByExternalRefResult = UserByExternalRefCacheValue | null;

async function readCachedUserByExternalRef(params: {
	cacheGateway: CacheGateway;
	cacheParams: GetUserByExternalRef.Params;
}): Promise<CachedUserByExternalRefResult> {
	try {
		const cached = await params.cacheGateway.get(
			userByExternalRefCachePolicy,
			params.cacheParams,
		);
		if (cached === null) {
			return null;
		}
		return cached;
	} catch {
		// Cache read failure is non-fatal; fall through to repository.
		return null;
	}
}

async function writeUserByExternalRefCache(params: {
	cacheGateway: CacheGateway;
	cacheParams: GetUserByExternalRef.Params;
	user: User | null;
}): Promise<void> {
	try {
		await params.cacheGateway.set(
			userByExternalRefCachePolicy,
			params.cacheParams,
			params.user ?? userByExternalRefCacheMissValue,
		);
	} catch (error) {
		logger.warn({
			event: "users.get_user_by_external_ref.cache_write_failed",
			details: {
				externalSource: params.cacheParams.externalSource,
				externalRef: params.cacheParams.externalRef,
				error: error instanceof Error ? error.message : String(error),
			},
		});
	}
}

export function createGetUserByExternalRef(
	dependencies: GetUserByExternalRefDependencies,
) {
	return async function getUserByExternalRef(
		params: GetUserByExternalRef.Params,
	): Promise<User | null> {
		const cached = await readCachedUserByExternalRef({
			cacheGateway: dependencies.cacheGateway,
			cacheParams: params,
		});
		if (userByExternalRefCacheMissSchema.safeParse(cached).success) {
			return null;
		}
		const cachedUserParse = userSchema.safeParse(cached);
		if (cachedUserParse.success) {
			return cachedUserParse.data;
		}

		const user = await dependencies.userRepository.getByExternalRef(
			params.externalSource,
			params.externalRef,
		);

		await writeUserByExternalRefCache({
			cacheGateway: dependencies.cacheGateway,
			cacheParams: params,
			user,
		});

		return user;
	};
}
