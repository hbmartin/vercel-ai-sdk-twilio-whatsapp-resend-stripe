import { z } from "zod";
import { ValidationError } from "./errors";

/**
 * Branded type for validated user names.
 * Guarantees the value has been validated and trimmed.
 * Use `toUserName()` to create instances or `userNameSchema` for Zod parsing.
 */
declare const UserNameBrand: unique symbol;
export type UserName = string & {
	readonly [UserNameBrand]: typeof UserNameBrand;
};

/**
 * Zod schema that validates and produces a UserName.
 * Trims whitespace and ensures non-empty.
 */
export const userNameSchema = z.string().transform((val, ctx): UserName => {
	const trimmed = val.trim();
	if (trimmed.length === 0) {
		ctx.addIssue({
			code: z.ZodIssueCode.custom,
			message: "Name must be a non-empty string",
		});
		return z.NEVER;
	}
	return trimmed as UserName;
});

/**
 * Convert a string to a UserName.
 * Trims whitespace and validates non-empty.
 * @throws ValidationError if the value is empty or whitespace
 */
export function toUserName(value: string): UserName {
	const trimmed = value.trim();

	if (trimmed.length === 0) {
		throw new ValidationError(
			`Invalid name: "${value}" is empty or whitespace.`,
			{ fieldErrors: { name: ["Name must be a non-empty string"] } },
		);
	}

	return trimmed as UserName;
}

export function getNameFromEmail(email: string): UserName {
	const username = email.split("@")[0] || email;
	const parts = username.split(".");
	const name = parts
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join(" ");
	return name as UserName;
}
