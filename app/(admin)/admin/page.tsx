import { notFound, redirect } from "next/navigation";
import { auth } from "@/app/(auth)/auth";
import { getAdminUseCases } from "@/app/composition/admin";
import {
	hasPermission,
	PERMISSION_KEYS,
	type PermissionKey,
} from "@/modules/admin";
import { asUserId } from "@/modules/kernel/domain";

export default async function AdminPage() {
	const session = await auth();

	if (!session?.user?.id) {
		redirect("/login");
	}

	const adminUseCases = getAdminUseCases();
	const permissions = await adminUseCases.getActorPermissions({
		userId: asUserId(session.user.id),
	});

	const globalScope = { scopeType: "global" as const };
	const sectionFallbacks: Array<{
		permissionKey: PermissionKey;
		path: string;
	}> = [
		{ permissionKey: PERMISSION_KEYS.MESSAGES_READ, path: "/admin/messages" },
		{ permissionKey: PERMISSION_KEYS.EVENTS_READ, path: "/admin/events" },
		{ permissionKey: PERMISSION_KEYS.INVITES_READ, path: "/admin/invites" },
		{
			permissionKey: PERMISSION_KEYS.SUBSCRIPTIONS_READ,
			path: "/admin/funnel",
		},
		{
			permissionKey: PERMISSION_KEYS.SUBSCRIPTIONS_READ,
			path: "/admin/subscriptions",
		},
		{ permissionKey: PERMISSION_KEYS.TEMPLATES_READ, path: "/admin/templates" },
		{
			permissionKey: PERMISSION_KEYS.INTRODUCTIONS_READ,
			path: "/admin/introductions",
		},
		{ permissionKey: PERMISSION_KEYS.AUDIT_READ, path: "/admin/audit" },
		{ permissionKey: PERMISSION_KEYS.ACCESS_READ, path: "/admin/access" },
		{ permissionKey: PERMISSION_KEYS.USERS_READ, path: "/admin/managers" },
	];

	for (const section of sectionFallbacks) {
		if (hasPermission(permissions, section.permissionKey, globalScope)) {
			redirect(section.path);
		}
	}

	notFound();
}
