import type { NormalizedEmail } from "@/modules/kernel";
import type { UserId } from "@/modules/kernel/domain";
import type { PermissionKey } from "../../domain";

export interface AuditLogEntry {
	id: string;
	action: "grant" | "revoke";
	targetUserId: UserId;
	targetUserEmail: string;
	permissionKey: PermissionKey;
	scopeType: string;
	scopeId?: string;
	actorUserId?: UserId;
	actorUserEmail?: NormalizedEmail;
	timestamp: Date;
}

export interface GetAuditLogParams {
	page: number;
	limit: number;
	action?: "grant" | "revoke";
	userId?: UserId;
	permissionKey?: string;
}

export interface GetAuditLogResult {
	entries: AuditLogEntry[];
	total: number;
}

export interface AdminAuditRepository {
	getAuditLog: (params: GetAuditLogParams) => Promise<GetAuditLogResult>;
}
