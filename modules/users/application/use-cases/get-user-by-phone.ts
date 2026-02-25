import { cacheAside } from "@/modules/kernel/application/cache/cache-aside";
import type { CacheGateway } from "@/modules/kernel/application/ports/cache-gateway";
import type { User } from "../../domain";
import {
	type UserByPhoneCacheParams,
	userByPhoneCachePolicy,
} from "../cache/user-by-phone-cache-policy";
import type { UserRepository } from "../ports/user-repository";

export namespace GetUserByPhone {
	export interface Params extends UserByPhoneCacheParams {}
}

export interface GetUserByPhoneDependencies {
	userRepository: UserRepository;
	cacheGateway: CacheGateway;
}

export function createGetUserByPhone(dependencies: GetUserByPhoneDependencies) {
	return function getUserByPhone(
		params: GetUserByPhone.Params,
	): Promise<User | null> {
		return cacheAside({
			cacheGateway: dependencies.cacheGateway,
			policy: userByPhoneCachePolicy,
			params,
			loader: () => dependencies.userRepository.getByPhone(params.phone),
		});
	};
}
