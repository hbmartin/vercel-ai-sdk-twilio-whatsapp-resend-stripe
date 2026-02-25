import { generateId } from "ai";
import { genSaltSync, hashSync } from "bcrypt-ts";

/**
 * Timing attack mitigation for authentication.
 *
 * When authentication fails because a user doesn't exist or has no password,
 * we still perform a hash comparison against this dummy hash. This ensures
 * consistent response times regardless of whether the user exists, preventing
 * attackers from enumerating valid emails by measuring response times.
 */
let cachedDummyPasswordHash: string | undefined;

export function getDummyPasswordHash(): string {
	if (cachedDummyPasswordHash !== undefined) {
		return cachedDummyPasswordHash;
	}

	const password = generateId();
	const salt = genSaltSync(10);
	const hash = hashSync(password, salt);

	cachedDummyPasswordHash = hash;
	return hash;
}
