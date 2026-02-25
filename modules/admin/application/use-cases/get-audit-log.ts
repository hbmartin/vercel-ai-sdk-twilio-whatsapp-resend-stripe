import type { UserId } from "@/modules/kernel/domain";
import { PERMISSION_KEYS, validatePaginationParams } from "../../domain";
import type {
	AdminAuditRepository,
	GetAuditLogResult,
} from "../ports/admin-audit-repository";
import type { createAssertPermission } from "./assert-permission";

export namespace GetAuditLog {
	/**
	 * Parameters for fetching the audit log.
	 * @property page - Page number for pagination. Must be >= 1.
	 * @property limit - Number of records per page. Must be between 1 and 100 (inclusive).
	 */
	export interface Params {
		actorUserId: UserId;
		/** Page number (1-indexed). Must be >= 1. */
		page: number;
		/** Records per page. Must be between 1 and 100 (inclusive). */
		limit: number;
		filters?: {
			action?: "grant" | "revoke";
			userId?: UserId;
			permissionKey?: string;
		};
	}
}

export interface GetAuditLogDependencies {
	auditRepository: AdminAuditRepository;
	assertPermission: ReturnType<typeof createAssertPermission>;
}

export function createGetAuditLog(dependencies: GetAuditLogDependencies) {
	const { auditRepository, assertPermission } = dependencies;

	return async function getAuditLog(
		params: GetAuditLog.Params,
	): Promise<GetAuditLogResult> {
		// Authorization first: prevents unauthorized users from probing validation rules
		await assertPermission({
			actorUserId: params.actorUserId,
			permissionKey: PERMISSION_KEYS.AUDIT_READ,
			scope: { scopeType: "global" },
		});

		validatePaginationParams(params.page, params.limit);

		return auditRepository.getAuditLog({
			page: params.page,
			limit: params.limit,
			...(params.filters?.action && { action: params.filters.action }),
			...(params.filters?.userId && { userId: params.filters.userId }),
			...(params.filters?.permissionKey && {
				permissionKey: params.filters.permissionKey,
			}),
		});
	};
}
