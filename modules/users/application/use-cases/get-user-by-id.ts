import type { UserId } from "@/modules/kernel/domain";
import type { User } from "../../domain";
import type { UserRepository } from "../ports/user-repository";

export namespace GetUserById {
	export interface Params {
		id: UserId;
	}
}

export interface GetUserByIdDependencies {
	userRepository: UserRepository;
}

export function createGetUserById(dependencies: GetUserByIdDependencies) {
	return async function getUserById(
		params: GetUserById.Params,
	): Promise<User | undefined> {
		const user = await dependencies.userRepository.getById(params.id);
		return user === null ? undefined : user;
	};
}
