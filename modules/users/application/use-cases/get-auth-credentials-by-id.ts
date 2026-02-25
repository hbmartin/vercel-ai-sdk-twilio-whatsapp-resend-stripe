import type { UserId } from "@/modules/kernel/domain";
import type { AuthCredentials } from "../../domain";
import type { UserRepository } from "../ports/user-repository";

export function createGetAuthCredentialsById(dependencies: {
	userRepository: UserRepository;
}) {
	return function getAuthCredentialsById(params: {
		id: UserId;
	}): Promise<AuthCredentials | null> {
		return dependencies.userRepository.getCredentialsById(params.id);
	};
}
