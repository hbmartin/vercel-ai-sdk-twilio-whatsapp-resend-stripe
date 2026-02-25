import type { NormalizedEmail } from "@/modules/kernel";
import { AppError, type E164PhoneNumber } from "@/modules/kernel/domain";
import type { ExternalRef, ExternalServiceId } from "./external-service";

export type DuplicateUserConflictField =
	| "email"
	| "phone"
	| "external_identity"
	| "unknown";

export interface ExternalIdentity {
	source: ExternalServiceId;
	ref: ExternalRef;
}

export interface DuplicateUserErrorDetails {
	email?: NormalizedEmail | undefined;
	phone?: E164PhoneNumber | undefined;
	externalIdentity?: ExternalIdentity | undefined;
	conflictField?: DuplicateUserConflictField | undefined;
	cause?: unknown;
}

export class DuplicateUserError extends AppError {
	readonly email: NormalizedEmail | undefined;
	readonly phone: E164PhoneNumber | undefined;
	readonly externalIdentity: ExternalIdentity | undefined;
	readonly conflictField: DuplicateUserConflictField;

	constructor(details: DuplicateUserErrorDetails) {
		super({
			code: "users.duplicate",
			message:
				"A user with this email, phone, or external identity already exists",
			category: "conflict",
			details: {
				email: details.email,
				phone: details.phone,
				externalIdentity: details.externalIdentity,
				conflictField: details.conflictField ?? "unknown",
			},
			cause: details.cause,
		});
		this.name = "DuplicateUserError";
		this.email = details.email;
		this.phone = details.phone;
		this.externalIdentity = details.externalIdentity;
		this.conflictField = details.conflictField ?? "unknown";
	}
}

export function isDuplicateUserError(
	error: unknown,
): error is DuplicateUserError {
	return error instanceof DuplicateUserError;
}
