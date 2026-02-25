import { cache } from "react";
import { auth } from "@/app/(auth)/auth";
import { getAdminUseCases } from "@/app/composition/admin";
import type { AdminPermissions } from "@/components/admin/admin-context";
import type { AvailableSections } from "@/components/admin/types";
import {
	type AdminPermission,
	hasPermission,
	PERMISSION_KEYS,
	type PermissionKey,
} from "@/modules/admin";
import { asUserId } from "@/modules/kernel/domain";

type ResolvedAdminPermissions =
	| { status: "unauthenticated" }
	| {
			status: "authenticated";
			hasAnyPermission: boolean;
			permissions: AdminPermissions;
	  };

const UNAUTHENTICATED_RESULT: ResolvedAdminPermissions = {
	status: "unauthenticated",
} as const;

const GLOBAL_SCOPE = { scopeType: "global" as const };

function computeAvailableSections(
	permissions: AdminPermission[],
): AvailableSections {
	const check = (key: PermissionKey) =>
		hasPermission(permissions, key, GLOBAL_SCOPE);

	return {
		managers: check(PERMISSION_KEYS.USERS_READ),
		access: check(PERMISSION_KEYS.ACCESS_READ),
		audit: check(PERMISSION_KEYS.AUDIT_READ),
		introductions: check(PERMISSION_KEYS.INTRODUCTIONS_READ),
		invites: check(PERMISSION_KEYS.INVITES_READ),
		subscriptions: check(PERMISSION_KEYS.SUBSCRIPTIONS_READ),
		funnel: check(PERMISSION_KEYS.SUBSCRIPTIONS_READ),
		messages: check(PERMISSION_KEYS.MESSAGES_READ),
		events: check(PERMISSION_KEYS.EVENTS_READ),
		templates: check(PERMISSION_KEYS.TEMPLATES_READ),
		"email-status": check(PERMISSION_KEYS.INTRODUCTIONS_READ),
		"twilio-alerts": check(PERMISSION_KEYS.MESSAGES_READ),
	};
}

function computeWritePermissions(permissions: AdminPermission[]) {
	const check = (key: PermissionKey) =>
		hasPermission(permissions, key, GLOBAL_SCOPE);

	return {
		canEditUsers: check(PERMISSION_KEYS.USERS_WRITE),
		canManageAccess: check(PERMISSION_KEYS.ACCESS_WRITE),
		canWriteMessages: check(PERMISSION_KEYS.MESSAGES_WRITE),
		canWriteEvents: check(PERMISSION_KEYS.EVENTS_WRITE),
		canWriteTemplates: check(PERMISSION_KEYS.TEMPLATES_WRITE),
		canWriteInvites: check(PERMISSION_KEYS.INVITES_WRITE),
	};
}

export const resolveAdminPermissions = cache(
	async (): Promise<ResolvedAdminPermissions> => {
		const session = await auth();

		if (!session?.user?.id) {
			return UNAUTHENTICATED_RESULT;
		}

		const adminUseCases = getAdminUseCases();
		const permissions = await adminUseCases.getActorPermissions({
			userId: asUserId(session.user.id),
		});

		const hasAnyPermission = Object.values(PERMISSION_KEYS).some((key) =>
			hasPermission(permissions, key, GLOBAL_SCOPE),
		);

		return {
			status: "authenticated",
			hasAnyPermission,
			permissions: {
				...computeWritePermissions(permissions),
				availableSections: computeAvailableSections(permissions),
				userEmail: session.user.email ?? undefined,
			},
		};
	},
);
