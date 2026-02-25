import type { Session } from "next-auth";
import { getAdminUseCases } from "@/app/composition/admin";
import {
	asUserId,
	createAppErrorFromCode,
	type UserId,
} from "@/modules/kernel/domain";
import { mapErrorToResponse } from "@/modules/kernel/transport/http-error-mapper";
import type { PermissionKey, PermissionScopeParams } from "../domain";
import type { AdminUseCases } from "../factory";

interface AdminAuthSuccess {
	actorUserId: UserId;
	adminUseCases: AdminUseCases;
}

type AdminAuthResult = AdminAuthSuccess | Response;

export interface VerifyAdminAuthParams {
	session: Session | null;
	requiredPermission?: PermissionKey;
	scope?: PermissionScopeParams;
}

/**
 * Validates session auth for admin routes.
 * Returns the actorUserId and adminUseCases, or an error Response.
 * Used to eliminate duplicate auth validation patterns in admin API routes.
 */
export async function verifyAdminAuth(
	params: VerifyAdminAuthParams,
): Promise<AdminAuthResult> {
	if (!params.session?.user?.id) {
		return mapErrorToResponse(createAppErrorFromCode("unauthorized:api"));
	}

	const actorUserId = asUserId(params.session.user.id);
	const adminUseCases = getAdminUseCases();
	if (params.requiredPermission !== undefined) {
		try {
			await adminUseCases.assertPermission({
				actorUserId,
				permissionKey: params.requiredPermission,
				scope: params.scope ?? { scopeType: "global" },
			});
		} catch (error) {
			return mapErrorToResponse(error);
		}
	}

	return {
		actorUserId,
		adminUseCases,
	};
}

/**
 * Type guard to check if the result is a success (not a Response).
 */
export function isAdminAuthSuccess(
	result: AdminAuthResult,
): result is AdminAuthSuccess {
	return !(result instanceof Response);
}
