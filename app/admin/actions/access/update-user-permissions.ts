"use server";

import { getAdminUseCases } from "@/app/composition/admin";
import { PERMISSION_KEYS, parsePermissionKey } from "@/modules/admin";
import { asUserId } from "@/modules/kernel/domain";
import { type ActionResult, withAdminAction } from "../auth-utils";

const adminUseCases = getAdminUseCases();

export interface UpdateUserPermissionsParams {
	targetUserId: string;
	toGrant: string[];
	toRevoke: string[];
}

export interface UpdateUserPermissionsResult {
	granted: string[];
	revoked: string[];
}

// biome-ignore lint/suspicious/useAwait: Server Actions must be async per Next.js requirement
export async function updateUserPermissions(
	params: UpdateUserPermissionsParams,
): Promise<ActionResult<UpdateUserPermissionsResult>> {
	return withAdminAction(
		{
			permissionKey: PERMISSION_KEYS.ACCESS_WRITE,
			fallbackError: "Failed to update permissions",
		},
		async (session) => {
			const result = await adminUseCases.updateUserPermissions({
				actorUserId: session.userId,
				targetUserId: asUserId(params.targetUserId),
				toGrant: params.toGrant.map(parsePermissionKey),
				toRevoke: params.toRevoke.map(parsePermissionKey),
			});

			return {
				granted: result.granted,
				revoked: result.revoked,
			};
		},
	);
}
