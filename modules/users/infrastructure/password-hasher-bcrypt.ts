import { compare, hash } from "bcrypt-ts";
import { getPasswordHasherPolicy } from "@/modules/kernel/config/cryptography";
import type { PasswordHasher } from "../application/ports/password-hasher";

export interface PasswordHasherOptions {
	saltRounds?: number | undefined;
}

export function createPasswordHasher(
	options: PasswordHasherOptions = {},
): PasswordHasher {
	const policy = getPasswordHasherPolicy();
	const saltRounds = options.saltRounds ?? policy.bcryptCost;

	return {
		hash: (value: string) => hash(value, saltRounds),
		compare,
	};
}
