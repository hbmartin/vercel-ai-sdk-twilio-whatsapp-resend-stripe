import { normalizedEmailSchema } from "@/modules/kernel";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { User } from "../../domain";
import { userByEmailCachePolicy } from "./user-by-email-cache-policy";
import { userByExternalRefCachePolicy } from "./user-by-external-ref-cache-policy";
import { userByPhoneCachePolicy } from "./user-by-phone-cache-policy";

export interface UserCacheManagerDependencies {
	cacheGateway: CacheGateway;
}

export interface UserCacheManager {
	invalidateUser: (user: User) => Promise<void>;
	setUser: (user: User) => Promise<void>;
}

export function createUserCacheManager(
	dependencies: UserCacheManagerDependencies,
): UserCacheManager {
	const { cacheGateway } = dependencies;

	return {
		async invalidateUser(user: User): Promise<void> {
			const cacheDeletes = [
				cacheGateway.delete(userByEmailCachePolicy, {
					email: normalizedEmailSchema.parse(user.email),
				}),
				cacheGateway.delete(userByPhoneCachePolicy, { phone: user.phone }),
			];

			if (user.kind === "external") {
				cacheDeletes.push(
					cacheGateway.delete(userByExternalRefCachePolicy, {
						externalSource: user.externalSource,
						externalRef: user.externalRef,
					}),
				);
			}

			await Promise.all(cacheDeletes);
		},

		async setUser(user: User): Promise<void> {
			const cacheSets = [
				cacheGateway.set(
					userByEmailCachePolicy,
					{ email: normalizedEmailSchema.parse(user.email) },
					user,
				),
				cacheGateway.set(userByPhoneCachePolicy, { phone: user.phone }, user),
			];

			if (user.kind === "external") {
				cacheSets.push(
					cacheGateway.set(
						userByExternalRefCachePolicy,
						{
							externalSource: user.externalSource,
							externalRef: user.externalRef,
						},
						user,
					),
				);
			}

			await Promise.all(cacheSets);
		},
	};
}
