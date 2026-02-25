import { type NextRequest, NextResponse } from "next/server";
import { auth } from "@/app/(auth)/auth";
import { ADMIN_PAGE_SIZE, PERMISSION_KEYS } from "@/modules/admin";
import {
	isAdminAuthSuccess,
	verifyAdminAuth,
} from "@/modules/admin/transport/verify-admin-auth";
import { asUserId, createAppErrorFromCode } from "@/modules/kernel/domain";
import { mapErrorToResponse } from "@/modules/kernel/transport/http-error-mapper";
import { parsePaginationParams } from "@/modules/kernel/transport/pagination";

type AuditAction = "grant" | "revoke";
const VALID_ACTIONS: ReadonlySet<AuditAction> = new Set(["grant", "revoke"]);

function isValidAuditAction(value: string | null): value is AuditAction {
	return value !== null && VALID_ACTIONS.has(value as AuditAction);
}

export async function GET(request: NextRequest) {
	const session = await auth();
	const authResult = await verifyAdminAuth({
		session,
		requiredPermission: PERMISSION_KEYS.AUDIT_READ,
	});

	if (!isAdminAuthSuccess(authResult)) {
		return authResult;
	}

	const { actorUserId, adminUseCases } = authResult;

	try {
		const searchParams = request.nextUrl.searchParams;
		const { page, limit } = parsePaginationParams(searchParams, {
			defaultLimit: ADMIN_PAGE_SIZE,
		});
		const rawAction = searchParams.get("action");
		if (rawAction !== null && !isValidAuditAction(rawAction)) {
			return mapErrorToResponse(
				createAppErrorFromCode("bad_request:api", {
					message: "Invalid action",
				}),
			);
		}
		const action = rawAction ?? undefined;
		const userId = searchParams.get("userId");
		const permissionKey = searchParams.get("permissionKey");

		const result = await adminUseCases.getAuditLog({
			actorUserId,
			page,
			limit,
			filters: {
				...(action && { action }),
				...(userId && { userId: asUserId(userId) }),
				...(permissionKey && { permissionKey }),
			},
		});

		return NextResponse.json(result);
	} catch (error) {
		return mapErrorToResponse(error);
	}
}
