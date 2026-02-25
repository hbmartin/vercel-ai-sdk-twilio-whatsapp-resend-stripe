"use server";

import crypto from "node:crypto";
import { getUserUseCases } from "@/app/composition/users";
import { PERMISSION_KEYS } from "@/modules/admin";
import type { UserId } from "@/modules/kernel/domain";
import {
	ExternalUserPasswordForbiddenError,
	UserNotFoundError,
} from "@/modules/users/domain";
import { type ActionResult, withAdminAction } from "../auth-utils";

const userUseCases = getUserUseCases();

export async function resetUserPassword(
	userId: UserId,
): Promise<ActionResult<{ newPassword: string }>> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.USERS_WRITE,
			fallbackError: "Failed to reset password",
		},
		async () => {
			const user = await userUseCases.getUserById({ id: userId });
			if (!user) {
				throw new UserNotFoundError(userId);
			}
			if (user.kind === "external") {
				throw new ExternalUserPasswordForbiddenError({
					userId,
					action: "reset",
				});
			}

			const newPassword = crypto
				.randomBytes(18)
				.toString("base64")
				.slice(0, 24);

			await userUseCases.updateUser({
				id: userId,
				password: newPassword,
			});

			return { newPassword };
		},
	);
}
