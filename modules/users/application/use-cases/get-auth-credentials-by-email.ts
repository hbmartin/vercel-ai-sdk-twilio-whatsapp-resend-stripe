import type { NormalizedEmail } from "@/modules/kernel";
import type { AuthCredentials } from "../../domain";
import type { UserRepository } from "../ports/user-repository";

export function createGetAuthCredentialsByEmail(dependencies: {
	userRepository: UserRepository;
}) {
	return function getAuthCredentialsByEmail(params: {
		email: NormalizedEmail;
	}): Promise<AuthCredentials | null> {
		return dependencies.userRepository.getCredentialsByEmail(params.email);
	};
}
