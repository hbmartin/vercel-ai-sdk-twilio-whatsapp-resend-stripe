import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { normalizedEmailSchema } from "@/modules/kernel";
import { asUserId, createDatabaseError } from "@/modules/kernel/domain";
import { withDatabaseErrorDetails } from "@/modules/kernel/infrastructure/db/db-error-details";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db/index";
import {
	adminActionPermission,
	user as userTable,
} from "@/modules/kernel/infrastructure/db/schema";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type {
	AdminAuditRepository,
	AuditLogEntry,
	GetAuditLogParams,
	GetAuditLogResult,
} from "../../application/ports/admin-audit-repository";
import { parsePermissionKey } from "../../domain";

export interface AdminAuditRepositoryDependencies {
	db?: typeof defaultDb;
	logger?: Logger;
}

interface AuditRowData {
	id: string;
	userId: string;
	userEmail: string;
	permissionKey: string;
	scopeType: string;
	scopeId: string | null;
	grantedAt: Date;
	grantedBy: string | null;
	grantedByEmail: string | null;
	revokedAt: Date | null;
	revokedBy: string | null;
}

function buildFilterConditions(params: GetAuditLogParams) {
	const conditions: ReturnType<typeof eq>[] = [];

	if (params.userId) {
		conditions.push(eq(adminActionPermission.userId, params.userId));
	}

	if (params.permissionKey) {
		conditions.push(
			eq(adminActionPermission.permissionKey, params.permissionKey),
		);
	}

	if (params.action === "grant") {
		conditions.push(isNull(adminActionPermission.revokedAt));
	} else if (params.action === "revoke") {
		conditions.push(isNotNull(adminActionPermission.revokedAt));
	}

	return conditions.length > 0 ? and(...conditions) : undefined;
}

function mapRowToEntry(row: AuditRowData): AuditLogEntry {
	const isRevoke = row.revokedAt !== null;
	const actorId = isRevoke ? row.revokedBy : row.grantedBy;

	return {
		id: row.id,
		action: isRevoke ? "revoke" : "grant",
		targetUserId: asUserId(row.userId),
		targetUserEmail: normalizedEmailSchema.parse(row.userEmail),
		permissionKey: parsePermissionKey(row.permissionKey),
		scopeType: row.scopeType,
		...(row.scopeId && { scopeId: row.scopeId }),
		...(actorId && { actorUserId: asUserId(actorId) }),
		...(row.grantedByEmail && {
			actorUserEmail: normalizedEmailSchema.parse(row.grantedByEmail),
		}),
		timestamp: isRevoke && row.revokedAt ? row.revokedAt : row.grantedAt,
	};
}

export function createAdminAuditRepository(
	dependencies: AdminAuditRepositoryDependencies = {},
): AdminAuditRepository {
	const db = dependencies.db ?? defaultDb;
	const logger = dependencies.logger ?? createLogger("admin.audit.repository");

	return {
		async getAuditLog(params: GetAuditLogParams): Promise<GetAuditLogResult> {
			const { page, limit } = params;
			const offset = (page - 1) * limit;

			try {
				const targetUser = db
					.select({ id: userTable.id, email: userTable.email })
					.from(userTable)
					.as("targetUser");

				const actorUser = db
					.select({ id: userTable.id, email: userTable.email })
					.from(userTable)
					.as("actorUser");

				const whereClause = buildFilterConditions(params);

				const query = db
					.select({
						id: adminActionPermission.id,
						userId: adminActionPermission.userId,
						userEmail: targetUser.email,
						permissionKey: adminActionPermission.permissionKey,
						scopeType: adminActionPermission.scopeType,
						scopeId: adminActionPermission.scopeId,
						grantedAt: adminActionPermission.grantedAt,
						grantedBy: adminActionPermission.grantedBy,
						grantedByEmail: actorUser.email,
						revokedAt: adminActionPermission.revokedAt,
						revokedBy: adminActionPermission.revokedBy,
						total: sql<number>`count(${adminActionPermission.id}) OVER()`,
					})
					.from(adminActionPermission)
					.innerJoin(
						targetUser,
						eq(adminActionPermission.userId, targetUser.id),
					)
					.leftJoin(
						actorUser,
						eq(
							sql`COALESCE(${adminActionPermission.revokedBy}, ${adminActionPermission.grantedBy})`,
							actorUser.id,
						),
					)
					.where(whereClause)
					.orderBy(
						desc(
							sql`COALESCE(${adminActionPermission.revokedAt}, ${adminActionPermission.grantedAt})`,
						),
					)
					.limit(limit)
					.offset(offset);
				const rows = await query;

				return {
					entries: rows.map(mapRowToEntry),
					total: rows[0]?.total ?? 0,
				};
			} catch (error) {
				logger.error({
					event: "admin.audit.repository.get_audit_log_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ ...params }, error),
				});
				throw createDatabaseError("get audit log", error, { ...params });
			}
		},
	};
}
