import { and, count, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import {
	asUserId,
	createDatabaseError,
	InternalError,
	type UserId,
} from "@/modules/kernel/domain";
import {
	isUniqueConstraintViolation,
	withDatabaseErrorDetails,
} from "@/modules/kernel/infrastructure/db/db-error-details";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db/index";
import {
	adminActionPermission,
	user as userTable,
} from "@/modules/kernel/infrastructure/db/schema";
import type { DbLike } from "@/modules/kernel/infrastructure/db/types";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { User } from "@/modules/users";
import type {
	AdminPermissionRepository,
	AdminUserPermissions,
	GrantPermissionResult,
	RevokeIfNotLastResult,
} from "../../application/ports/admin-permission-repository";
import type {
	AdminPermissionAssignment,
	PermissionKey,
	PermissionScope,
} from "../../domain";
import {
	adminUserRowSchema,
	adminUserSelection,
	parseAdminUserRow,
} from "./admin-user-record";
import { tryMapPermissionKey, tryMapScope } from "./permission-mappers";

const permissionUserRowSchema = adminUserRowSchema.extend({
	permissionId: z.string(),
	permissionKey: z.string(),
	scopeType: z.string(),
	scopeId: z.string().nullable(),
	grantedAt: z.coerce.date(),
	grantedBy: z.string().nullable(),
});

export interface AdminPermissionRepositoryDependencies {
	db?: DbLike;
	logger?: Logger;
}

function tryMapAssignment(
	row: typeof adminActionPermission.$inferSelect,
	logger: Logger,
): AdminPermissionAssignment | undefined {
	const permissionKey = tryMapPermissionKey({
		value: row.permissionKey,
		logger,
		eventName: "admin.permissions.invalid_key_skipped",
	});
	if (!permissionKey) {
		return;
	}

	const scope = tryMapScope({
		scopeType: row.scopeType,
		scopeId: row.scopeId,
		logger,
		eventName: "admin.permissions.invalid_scope_skipped",
	});
	if (!scope) {
		return;
	}

	return {
		id: row.id,
		userId: asUserId(row.userId),
		permissionKey,
		scope,
		grantedAt: row.grantedAt,
		grantedBy: row.grantedBy ? asUserId(row.grantedBy) : undefined,
	};
}

function getScopeId(scope: PermissionScope): string | null {
	return scope.scopeType === "global" ? null : scope.scopeId;
}

function getScopeIdForLog(scope: PermissionScope): string | undefined {
	return scope.scopeType === "global" ? undefined : scope.scopeId;
}

function buildScopeWhere(scope: PermissionScope) {
	if (scope.scopeType === "global") {
		return and(
			eq(adminActionPermission.scopeType, scope.scopeType),
			isNull(adminActionPermission.scopeId),
		);
	}

	return and(
		eq(adminActionPermission.scopeType, scope.scopeType),
		eq(adminActionPermission.scopeId, scope.scopeId),
	);
}

function buildActivePermissionWhere(
	userId: string,
	permissionKey: string,
	scope: PermissionScope,
) {
	return and(
		eq(adminActionPermission.userId, userId),
		eq(adminActionPermission.permissionKey, permissionKey),
		buildScopeWhere(scope),
		isNull(adminActionPermission.revokedAt),
	);
}

function formatErrorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function logPermissionError(params: {
	logger: Logger;
	event: string;
	error: unknown;
	userId: UserId;
	permissionKey: string;
	scope: PermissionScope;
}): void {
	params.logger.error({
		event: params.event,
		error: formatErrorMessage(params.error),
		exception: params.error instanceof Error ? params.error : undefined,
		details: withDatabaseErrorDetails(
			{
				userId: params.userId,
				permissionKey: params.permissionKey,
				scopeType: params.scope.scopeType,
				scopeId: getScopeIdForLog(params.scope),
			},
			params.error,
		),
	});
}

async function insertPermissionAssignment(params: {
	db: DbLike;
	logger: Logger;
	userId: UserId;
	permissionKey: PermissionKey;
	scope: PermissionScope;
	grantedBy?: UserId | undefined;
}): Promise<AdminPermissionAssignment> {
	const scopeId = getScopeId(params.scope);
	const [row] = await params.db
		.insert(adminActionPermission)
		.values({
			userId: params.userId,
			permissionKey: params.permissionKey,
			scopeType: params.scope.scopeType,
			scopeId,
			grantedBy: params.grantedBy ?? null,
		})
		.returning();

	if (!row) {
		throw createDatabaseError(
			"grant_permission",
			new InternalError("Insert did not return a row"),
		);
	}

	// For newly inserted rows, we know the data is valid since it comes
	// from validated application layer input. If mapping fails here,
	// it indicates a bug.
	const assignment = tryMapAssignment(row, params.logger);
	if (!assignment) {
		throw createDatabaseError(
			"grant_permission",
			new InternalError("Failed to map newly inserted permission row"),
		);
	}

	return assignment;
}

function logGrantPermissionError(params: {
	logger: Logger;
	error: unknown;
	userId: UserId;
	permissionKey: PermissionKey;
	scope: PermissionScope;
}): void {
	logPermissionError({
		logger: params.logger,
		event: "admin.permissions.grant_failed",
		error: params.error,
		userId: params.userId,
		permissionKey: params.permissionKey,
		scope: params.scope,
	});
}

interface RevokeErrorParams {
	error: unknown;
	userId: UserId;
	permissionKey: string;
	scope: PermissionScope;
	eventName: string;
	actionDescription: string;
	logger: Logger;
}

/**
 * Handles revoke operation errors with consistent logging and error creation.
 * Shared by revokePermission and revokeIfNotLastHolder.
 */
function throwRevokeError(params: RevokeErrorParams): never {
	logPermissionError({
		logger: params.logger,
		event: params.eventName,
		error: params.error,
		userId: params.userId,
		permissionKey: params.permissionKey,
		scope: params.scope,
	});
	throw createDatabaseError(params.actionDescription, params.error, {
		userId: params.userId,
		permissionKey: params.permissionKey,
	});
}

type UserPermissionRow = User & {
	permissionId: string;
	permissionKey: string;
	scopeType: string;
	scopeId: string | null;
	grantedAt: Date;
	grantedBy: string | null;
};

function groupPermissionsByUser(
	rows: UserPermissionRow[],
	logger: Logger,
): AdminUserPermissions[] {
	const grouped = new Map<UserId, AdminUserPermissions>();

	for (const row of rows) {
		const permissionKey = tryMapPermissionKey({
			value: row.permissionKey,
			logger,
			eventName: "admin.permissions.invalid_key_skipped",
		});
		if (!permissionKey) {
			continue;
		}

		const scope = tryMapScope({
			scopeType: row.scopeType,
			scopeId: row.scopeId,
			logger,
			eventName: "admin.permissions.invalid_scope_skipped",
		});
		if (!scope) {
			continue;
		}

		const permission: AdminPermissionAssignment = {
			id: row.permissionId,
			userId: row.id,
			permissionKey,
			scope,
			grantedAt: row.grantedAt,
			grantedBy: row.grantedBy ? asUserId(row.grantedBy) : undefined,
		};

		const existing = grouped.get(row.id);
		if (existing) {
			existing.permissions.push(permission);
			continue;
		}

		grouped.set(row.id, {
			userId: row.id,
			email: row.email,
			phone: row.phone,
			permissions: [permission],
		});
	}

	return Array.from(grouped.values());
}

function createRepositoryImpl(
	db: DbLike,
	logger: Logger,
): AdminPermissionRepository {
	return {
		withTransaction<T>(
			fn: (repo: AdminPermissionRepository) => Promise<T>,
		): Promise<T> {
			return db.transaction(async (tx) => {
				const txRepo = createRepositoryImpl(tx, logger);
				return await fn(txRepo);
			});
		},
		async listActivePermissionsByUser(
			userId: UserId,
		): Promise<AdminPermissionAssignment[]> {
			try {
				const rows = await db
					.select()
					.from(adminActionPermission)
					.where(
						and(
							eq(adminActionPermission.userId, userId),
							isNull(adminActionPermission.revokedAt),
						),
					)
					.orderBy(desc(adminActionPermission.grantedAt));
				return rows
					.map((row) => tryMapAssignment(row, logger))
					.filter((a): a is AdminPermissionAssignment => a !== undefined);
			} catch (error) {
				logger.error({
					event: "admin.permissions.list_by_user_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ userId }, error),
				});
				throw createDatabaseError("list admin permissions by user", error, {
					userId,
				});
			}
		},

		async grantPermission(params): Promise<GrantPermissionResult> {
			const whereClause = buildActivePermissionWhere(
				params.userId,
				params.permissionKey,
				params.scope,
			);

			const fetchExistingOnConflict = async (
				error: unknown,
			): Promise<GrantPermissionResult | undefined> => {
				if (!isUniqueConstraintViolation(error)) {
					return;
				}
				const [existingRow] = await db
					.select()
					.from(adminActionPermission)
					.where(whereClause);

				if (!existingRow) {
					return;
				}

				const assignment = tryMapAssignment(existingRow, logger);
				return assignment ? { assignment, wasCreated: false } : undefined;
			};

			try {
				const assignment = await insertPermissionAssignment({
					db,
					logger,
					userId: params.userId,
					permissionKey: params.permissionKey,
					scope: params.scope,
					grantedBy: params.grantedBy,
				});
				return { assignment, wasCreated: true };
			} catch (error) {
				const existingResult = await fetchExistingOnConflict(error);
				if (existingResult) {
					return existingResult;
				}
				logGrantPermissionError({
					logger,
					error,
					userId: params.userId,
					permissionKey: params.permissionKey,
					scope: params.scope,
				});
				throw createDatabaseError("grant admin permission", error, {
					userId: params.userId,
					permissionKey: params.permissionKey,
				});
			}
		},

		async revokePermission(params): Promise<boolean> {
			try {
				const [row] = await db
					.update(adminActionPermission)
					.set({
						revokedAt: new Date(),
						revokedBy: params.revokedBy ?? null,
					})
					.where(
						and(
							eq(adminActionPermission.userId, params.userId),
							eq(adminActionPermission.permissionKey, params.permissionKey),
							buildScopeWhere(params.scope),
							isNull(adminActionPermission.revokedAt),
						),
					)
					.returning({ id: adminActionPermission.id });

				return Boolean(row?.id);
			} catch (error) {
				throwRevokeError({
					error,
					userId: params.userId,
					permissionKey: params.permissionKey,
					scope: params.scope,
					eventName: "admin.permissions.revoke_failed",
					actionDescription: "revoke admin permission",
					logger,
				});
			}
		},

		async revokeIfNotLastHolder(params): Promise<RevokeIfNotLastResult> {
			try {
				return await db.transaction(async (tx) => {
					// Lock ALL active holders of this permission to prevent TOCTOU race:
					// without this, two concurrent revocations could both see count=2,
					// proceed, and leave zero holders.
					const allHolders = await tx
						.select({
							id: adminActionPermission.id,
							userId: adminActionPermission.userId,
						})
						.from(adminActionPermission)
						.where(
							and(
								eq(adminActionPermission.permissionKey, params.permissionKey),
								buildScopeWhere(params.scope),
								isNull(adminActionPermission.revokedAt),
							),
						)
						.for("update");

					const existing = allHolders.find((h) => h.userId === params.userId);

					if (!existing) {
						return { outcome: "not_found" as const };
					}

					if (allHolders.length <= 1) {
						return { outcome: "is_last_holder" as const };
					}

					await tx
						.update(adminActionPermission)
						.set({
							revokedAt: new Date(),
							revokedBy: params.revokedBy ?? null,
						})
						.where(eq(adminActionPermission.id, existing.id));

					return { outcome: "revoked" as const };
				});
			} catch (error) {
				throwRevokeError({
					error,
					userId: params.userId,
					permissionKey: params.permissionKey,
					scope: params.scope,
					eventName: "admin.permissions.revoke_if_not_last_failed",
					actionDescription: "revoke admin permission if not last holder",
					logger,
				});
			}
		},

		async listUsersWithActivePermissions(): Promise<AdminUserPermissions[]> {
			try {
				const rows = await db
					.select({
						...adminUserSelection,
						permissionId: adminActionPermission.id,
						permissionKey: adminActionPermission.permissionKey,
						scopeType: adminActionPermission.scopeType,
						scopeId: adminActionPermission.scopeId,
						grantedAt: adminActionPermission.grantedAt,
						grantedBy: adminActionPermission.grantedBy,
					})
					.from(adminActionPermission)
					.innerJoin(userTable, eq(adminActionPermission.userId, userTable.id))
					.where(isNull(adminActionPermission.revokedAt))
					.orderBy(userTable.email, adminActionPermission.permissionKey);

				const parsedRows = permissionUserRowSchema.array().parse(rows);
				return groupPermissionsByUser(
					parsedRows.map((row) => ({ ...row, ...parseAdminUserRow(row) })),
					logger,
				);
			} catch (error) {
				logger.error({
					event: "admin.permissions.list_users_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({}, error),
				});
				throw createDatabaseError("list users with admin permissions", error);
			}
		},

		async countActiveHolders(
			permissionKey: PermissionKey,
			scope: PermissionScope,
		): Promise<number> {
			try {
				const [stats] = await db
					.select({ count: count(adminActionPermission.userId) })
					.from(adminActionPermission)
					.where(
						and(
							eq(adminActionPermission.permissionKey, permissionKey),
							buildScopeWhere(scope),
							isNull(adminActionPermission.revokedAt),
						),
					);

				return stats?.count ?? 0;
			} catch (error) {
				logger.error({
					event: "admin.permissions.count_holders_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails(
						{ permissionKey, scopeType: scope.scopeType },
						error,
					),
				});
				throw createDatabaseError("count admin permission holders", error, {
					permissionKey,
					scopeType: scope.scopeType,
				});
			}
		},
	};
}

export function createAdminPermissionRepository(
	dependencies: AdminPermissionRepositoryDependencies = {},
): AdminPermissionRepository {
	const db = dependencies.db ?? defaultDb;
	const logger = dependencies.logger ?? createLogger("admin.permissions.repo");
	return createRepositoryImpl(db, logger);
}
