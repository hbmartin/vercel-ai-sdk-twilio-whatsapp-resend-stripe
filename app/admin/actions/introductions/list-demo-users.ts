"use server";

import { getDemoUsers } from "@/app/composition/demo-introductions";
import { PERMISSION_KEYS } from "@/modules/admin";
import { withAdminAction, type ActionResult } from "../auth-utils";

export interface DemoUserItem {
	id: string;
	name: string;
	email: string;
}

export type ListDemoUsersResult = ActionResult<{
	users: DemoUserItem[];
}>;

export async function listDemoUsersAction(): Promise<ListDemoUsersResult> {
	return await withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.INTRODUCTIONS_WRITE,
			fallbackError: "Failed to load demo users",
		},
		async () => {
			const users = await getDemoUsers();
			return {
				users: users.map((user) => ({
					id: user.id,
					name: user.name,
					email: user.email,
				})),
			};
		},
	);
}
