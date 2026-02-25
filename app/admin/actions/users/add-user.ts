"use server";

import { z } from "zod";
import { getDefaultClock } from "@/app/composition/clock";
import { getUserUseCases } from "@/app/composition/users";
import { PERMISSION_KEYS } from "@/modules/admin";
import { isDuplicateUserError } from "@/modules/users/domain";
import { assertAdminAuth } from "../auth-utils";
import { type AddUserActionState, adminCreateUserSchema } from "./contracts";

const userUseCases = getUserUseCases();
const clock = getDefaultClock();

export async function addUser(
	_prevState: AddUserActionState,
	formData: FormData,
): Promise<AddUserActionState> {
	const authResult = await assertAdminAuth(PERMISSION_KEYS.USERS_WRITE);
	if (!authResult.authorized) {
		return { status: "forbidden", timestamp: clock.now().getTime() };
	}

	try {
		const { name, email, password, phone } = adminCreateUserSchema.parse({
			name: formData.get("name"),
			email: formData.get("email"),
			password: formData.get("password"),
			phone: formData.get("phone"),
		});

		await userUseCases.createUser({ name, email, password, phone });

		return { status: "success", timestamp: clock.now().getTime() };
	} catch (error) {
		if (error instanceof z.ZodError) {
			return { status: "invalid_data", timestamp: clock.now().getTime() };
		}

		if (isDuplicateUserError(error)) {
			if (error.conflictField === "phone") {
				return { status: "phone_exists", timestamp: clock.now().getTime() };
			}
			return { status: "user_exists", timestamp: clock.now().getTime() };
		}

		return { status: "failed", timestamp: clock.now().getTime() };
	}
}
