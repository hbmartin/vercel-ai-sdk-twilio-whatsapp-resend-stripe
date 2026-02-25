"use server";

import { cookies } from "next/headers";
import {
	ADMIN_LAST_PAGE_COOKIE,
	isValidAdminPath,
} from "@/components/admin/admin-paths";
import { isDevelopmentEnvironment } from "@/modules/kernel/config/environment";

export async function setAdminLastPage(path: string): Promise<void> {
	if (!isValidAdminPath(path)) {
		return;
	}

	const cookieStore = await cookies();
	cookieStore.set(ADMIN_LAST_PAGE_COOKIE, path, {
		path: "/",
		maxAge: 60 * 60 * 24 * 30,
		sameSite: "lax",
		httpOnly: true,
		secure: !isDevelopmentEnvironment,
	});
}
