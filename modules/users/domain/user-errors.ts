import type { UserId } from "@/modules/kernel/domain";
import { AppError } from "@/modules/kernel/domain";

export class UserNotFoundError extends AppError {
	constructor(userId: UserId) {
		super({
			code: "users.not_found",
			message: "User not found",
			category: "not_found",
			details: { userId },
		});
		this.name = "UserNotFoundError";
	}
}

type PasswordAction = "reset" | "set";

export class ExternalUserPasswordForbiddenError extends AppError {
	constructor(params: { userId: UserId; action: PasswordAction }) {
		const message =
			params.action === "reset"
				? "Cannot reset password for external users"
				: "Cannot set password for external users";
		super({
			code: "users.external_password_forbidden",
			message,
			category: "forbidden",
			details: { userId: params.userId, action: params.action },
		});
		this.name = "ExternalUserPasswordForbiddenError";
	}
}
