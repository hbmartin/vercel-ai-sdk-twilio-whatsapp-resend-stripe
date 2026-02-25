import { z } from "zod";
import type { ActionResult } from "@/app/admin/actions/auth-utils";
import type { NormalizedEmail } from "@/modules/kernel";
import { normalizedEmailSchema } from "@/modules/kernel";
import type { UserId } from "@/modules/kernel/domain";
import {
	type E164PhoneNumber,
	e164PhoneNumberSchema,
	type UserName,
	userNameSchema,
} from "@/modules/kernel/domain";
import type { ListUsersPaginatedResult, UserKind } from "@/modules/users";
import { passwordSchema } from "@/modules/users/domain/password-policy";

// ============================================================================
// Schema
// ============================================================================

export const adminCreateUserSchema = z.object({
	name: userNameSchema,
	email: normalizedEmailSchema,
	password: passwordSchema,
	phone: e164PhoneNumberSchema,
});

// ============================================================================
// Types
// ============================================================================

export interface AddUserActionState {
	status:
		| "idle"
		| "success"
		| "failed"
		| "invalid_data"
		| "user_exists"
		| "phone_exists"
		| "forbidden";
	/** Monotonic trigger to ensure useEffect runs on every submission, even with identical statuses */
	timestamp?: number;
}

export interface UpdateUserParams {
	id: UserId;
	name?: UserName;
	email?: NormalizedEmail;
	phone?: E164PhoneNumber;
	password?: string;
}

export interface UpdateUserResult {
	user: { id: UserId; email: NormalizedEmail };
	syncWarning?: string;
}

export interface ListUsersParams {
	page?: number;
	limit?: number;
	search?: string;
	kind?: UserKind;
}

export type ListUsersResult = ActionResult<ListUsersPaginatedResult>;
