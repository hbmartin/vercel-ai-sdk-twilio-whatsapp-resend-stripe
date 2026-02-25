import { cacheAside } from "@/modules/kernel/application/cache/cache-aside";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { User } from "../../domain";
import {
	type UserByEmailCacheParams,
	userByEmailCachePolicy,
} from "../cache/user-by-email-cache-policy";
import type { UserRepository } from "../ports/user-repository";

export namespace GetUserByEmail {
	export interface Params extends UserByEmailCacheParams {}
}

export interface GetUserByEmailDependencies {
	userRepository: UserRepository;
	cacheGateway: CacheGateway;
}

export function createGetUserByEmail(dependencies: GetUserByEmailDependencies) {
	return function getUserByEmail(
		params: GetUserByEmail.Params,
	): Promise<User | null> {
		return cacheAside({
			cacheGateway: dependencies.cacheGateway,
			policy: userByEmailCachePolicy,
			params,
			loader: () => dependencies.userRepository.getByEmail(params.email),
		});
	};
}
