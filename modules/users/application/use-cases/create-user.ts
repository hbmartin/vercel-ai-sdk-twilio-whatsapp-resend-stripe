import type { NormalizedEmail } from "@/modules/kernel";
import type { E164PhoneNumber, UserName } from "@/modules/kernel/domain";
import type { User } from "../../domain";
import type { PasswordHasher } from "../ports/password-hasher";
import type { UserRepository } from "../ports/user-repository";

export namespace CreateUser {
	export interface Params {
		email: NormalizedEmail;
		name: UserName;
		password: string;
		phone: E164PhoneNumber;
	}
}

export interface CreateUserDependencies {
	userRepository: UserRepository;
	passwordHasher: PasswordHasher;
}

export function createCreateUser(dependencies: CreateUserDependencies) {
	return async function createUser(params: CreateUser.Params): Promise<User> {
		const hashedPassword = await dependencies.passwordHasher.hash(
			params.password,
		);
		return dependencies.userRepository.create({
			kind: "internal",
			email: params.email,
			name: params.name,
			hashedPassword,
			phone: params.phone,
		});
	};
}
