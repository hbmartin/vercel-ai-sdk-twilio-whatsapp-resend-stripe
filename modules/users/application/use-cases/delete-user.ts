import type { UserId } from "@/modules/kernel/domain";
import { UserNotFoundError } from "../../domain";
import type { UserCacheManager } from "../cache/user-cache-invalidator";
import type { UserRepository } from "../ports/user-repository";

export namespace DeleteUser {
	export interface Params {
		id: UserId;
	}
}

export interface DeleteUserDependencies {
	userRepository: UserRepository;
	cacheManager: UserCacheManager;
}

export function createDeleteUser(dependencies: DeleteUserDependencies) {
	return async function deleteUser(params: DeleteUser.Params): Promise<void> {
		const { userRepository, cacheManager } = dependencies;

		const deletedUser = await userRepository.deleteByIdReturningUser(params.id);
		if (!deletedUser) {
			throw new UserNotFoundError(params.id);
		}

		await cacheManager.invalidateUser(deletedUser);
	};
}
