import type { NormalizedEmail } from "@/modules/kernel";
import type {
	E164PhoneNumber,
	UserId,
	UserName,
} from "@/modules/kernel/domain";
import type { User } from "../../domain";
import {
	ExternalUserPasswordForbiddenError,
	UserNotFoundError,
} from "../../domain";
import type { UserCacheManager } from "../cache/user-cache-invalidator";
import type { PasswordHasher } from "../ports/password-hasher";
import type { UserRepository } from "../ports/user-repository";

export namespace UpdateUser {
	export interface Params {
		id: UserId;
		email?: NormalizedEmail | undefined;
		phone?: E164PhoneNumber | undefined;
		name?: UserName | undefined;
		password?: string | undefined;
		lastExternalVerificationAt?: Date | undefined;
	}

	export interface Result {
		user: User;
		externalFieldsChanged: boolean;
	}
}

export interface UpdateUserDependencies {
	userRepository: UserRepository;
	passwordHasher: PasswordHasher;
	cacheManager: UserCacheManager;
}

async function validatePasswordUpdateAllowed(
	userRepository: UserRepository,
	userId: UserId,
): Promise<void> {
	const existingUser = await userRepository.getById(userId);
	if (!existingUser) {
		throw new UserNotFoundError(userId);
	}
	if (existingUser.kind === "external") {
		throw new ExternalUserPasswordForbiddenError({
			userId,
			action: "set",
		});
	}
}

function didExternalFieldsChange(previous: User, updated: User): boolean {
	return (
		previous.name !== updated.name ||
		previous.email !== updated.email ||
		previous.phone !== updated.phone
	);
}

export function createUpdateUser(dependencies: UpdateUserDependencies) {
	return async function updateUser(
		params: UpdateUser.Params,
	): Promise<UpdateUser.Result> {
		const { userRepository, passwordHasher, cacheManager } = dependencies;

		if (params.password !== undefined) {
			await validatePasswordUpdateAllowed(userRepository, params.id);
		}

		const hashedPassword = params.password
			? await passwordHasher.hash(params.password)
			: undefined;

		const updateResult = await userRepository.update({
			id: params.id,
			email: params.email,
			phone: params.phone,
			name: params.name,
			hashedPassword,
			lastExternalVerificationAt: params.lastExternalVerificationAt,
		});

		if (updateResult.outcome === "not_found") {
			throw new UserNotFoundError(params.id);
		}

		// Sequential to avoid race condition when email/phone unchanged
		await cacheManager.invalidateUser(updateResult.previous);
		await cacheManager.setUser(updateResult.updated);

		const { previous, updated } = updateResult;
		return {
			user: updated,
			externalFieldsChanged: didExternalFieldsChange(previous, updated),
		};
	};
}
