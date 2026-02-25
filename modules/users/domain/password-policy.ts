import { z } from "zod";

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

const COMMON_BREACHED_PASSWORDS = new Set([
	"123456",
	"123456789",
	"12345678",
	"12345",
	"111111",
	"abc123",
	"iloveyou",
	"password",
	"password1",
	"password123",
	"password123!",
	"qwerty",
	"qwerty123",
	"welcome",
	"admin",
	"letmein",
	"monkey",
	"dragon",
	"sunshine",
	"football",
	"princess",
]);

const characterClassPatterns = {
	lowercase: /[a-z]/,
	uppercase: /[A-Z]/,
	number: /[0-9]/,
	symbol: /[^a-zA-Z0-9]/,
} as const;

function countCharacterClasses(password: string): number {
	return Object.values(characterClassPatterns).reduce((count, pattern) => {
		return count + (pattern.test(password) ? 1 : 0);
	}, 0);
}

function isCommonBreachedPassword(password: string): boolean {
	return COMMON_BREACHED_PASSWORDS.has(password.toLowerCase());
}

export const passwordSchema = z
	.string()
	.min(PASSWORD_MIN_LENGTH, {
		message: `Password must be at least ${PASSWORD_MIN_LENGTH} characters long`,
	})
	.max(PASSWORD_MAX_LENGTH, {
		message: `Password must be at most ${PASSWORD_MAX_LENGTH} characters long`,
	})
	.refine((password) => countCharacterClasses(password) >= 3, {
		message:
			"Password must include at least 3 of: lowercase, uppercase, number, symbol",
	})
	.refine((password) => !isCommonBreachedPassword(password), {
		message: "Password is too common; choose a less predictable password",
	});
