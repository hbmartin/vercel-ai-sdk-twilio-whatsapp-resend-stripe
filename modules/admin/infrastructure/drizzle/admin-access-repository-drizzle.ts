import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import {
	asUserId,
	createDatabaseError,
	type UserId,
} from "@/modules/kernel/domain";
import { withDatabaseErrorDetails } from "@/modules/kernel/infrastructure/db/db-error-details";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db/index";
import { buildPagedUsersQuery } from "@/modules/kernel/infrastructure/db/queries/paged-users-query";
import { adminActionPermission } from "@/modules/kernel/infrastructure/db/schema";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { UserWithLastMessage } from "@/modules/users";
import type {
	AdminAccessRepository,
	ListAccessUsersParams,
	ListAccessUsersResult,
} from "../../application/ports/admin-access-repository";
import type { AdminUserPermissions } from "../../application/ports/admin-permission-repository";
import type { AdminPermissionAssignment } from "../../domain";
import { adminUserRowSchema, parseAdminUserRow } from "./admin-user-record";
import { tryMapPermissionKey, tryMapScope } from "./permission-mappers";

export interface AdminAccessRepositoryDependencies {
	db?: typeof defaultDb;
	logger?: Logger;
}

type DbClient = typeof defaultDb;

const accessUserRowSchema = adminUserRowSchema.extend({
	isTotpEnabled: z.boolean(),
	lastMessageAt: z.coerce.date().nullable(),
	total: z.coerce.number(),
	permissionId: z.string().nullable(),
	permissionKey: z.string().nullable(),
	scopeType: z.string().nullable(),
	scopeId: z.string().nullable(),
	grantedAt: z.coerce.date().nullable(),
	grantedBy: z.string().nullable(),
});

type AccessUserRow = z.infer<typeof accessUserRowSchema>;

function parseAccessRows(rows: unknown[]): AccessUserRow[] {
	return accessUserRowSchema.array().parse(rows);
}

async function fetchAccessUserRows(
	db: DbClient,
	params: ListAccessUsersParams,
): Promise<AccessUserRow[]> {
	const { page, limit, search } = params;
	const pagedUsers = buildPagedUsersQuery({
		db,
		page,
		limit,
		search,
		kind: "internal",
	}).as("pagedUsers");

	const rows = await db
		.select({
			id: pagedUsers.id,
			name: pagedUsers.name,
			email: pagedUsers.email,
			phone: pagedUsers.phone,
			kind: pagedUsers.kind,
			status: pagedUsers.status,
			externalSource: pagedUsers.externalSource,
			externalRef: pagedUsers.externalRef,
			lastExternalVerificationAt: pagedUsers.lastExternalVerificationAt,
			isTotpEnabled: pagedUsers.isTotpEnabled,
			lastMessageAt: pagedUsers.lastMessageAt,
			total: pagedUsers.total,
			permissionId: adminActionPermission.id,
			permissionKey: adminActionPermission.permissionKey,
			scopeType: adminActionPermission.scopeType,
			scopeId: adminActionPermission.scopeId,
			grantedAt: adminActionPermission.grantedAt,
			grantedBy: adminActionPermission.grantedBy,
		})
		.from(pagedUsers)
		.leftJoin(
			adminActionPermission,
			and(
				eq(adminActionPermission.userId, pagedUsers.id),
				isNull(adminActionPermission.revokedAt),
			),
		)
		.orderBy(pagedUsers.email, adminActionPermission.permissionKey);

	return parseAccessRows(rows);
}

function buildPermissionAssignment(
	row: AccessUserRow,
	userId: UserId,
	logger: Logger,
): AdminPermissionAssignment | null {
	if (
		!(row.permissionId && row.permissionKey && row.scopeType && row.grantedAt)
	) {
		return null;
	}

	const permissionKey = tryMapPermissionKey({
		value: row.permissionKey,
		logger,
		eventName: "admin.access.permissions.invalid_key_skipped",
	});
	const scope = tryMapScope({
		scopeType: row.scopeType,
		scopeId: row.scopeId,
		logger,
		eventName: "admin.access.permissions.invalid_scope_skipped",
	});
	if (!(permissionKey && scope)) {
		return null;
	}

	return {
		id: row.permissionId,
		userId,
		permissionKey,
		scope,
		grantedAt: row.grantedAt,
		...(row.grantedBy ? { grantedBy: asUserId(row.grantedBy) } : {}),
	};
}

function buildAccessUsersResult(
	rows: AccessUserRow[],
	logger: Logger,
): ListAccessUsersResult {
	if (rows.length === 0) {
		return {
			users: { users: [], total: 0 },
			permissions: [],
		};
	}

	const users: UserWithLastMessage[] = [];
	const seenUsers = new Set<UserId>();
	const permissionsByUser = new Map<UserId, AdminUserPermissions>();

	for (const row of rows) {
		const user = parseAdminUserRow(row);

		if (!seenUsers.has(user.id)) {
			seenUsers.add(user.id);
			users.push({
				...user,
				isTotpEnabled: row.isTotpEnabled,
				lastMessageAt: row.lastMessageAt,
			});
		}

		const assignment = buildPermissionAssignment(row, user.id, logger);
		if (!assignment) {
			continue;
		}

		const existing = permissionsByUser.get(user.id);
		if (existing) {
			existing.permissions.push(assignment);
			continue;
		}

		permissionsByUser.set(user.id, {
			userId: user.id,
			email: user.email,
			phone: user.phone,
			permissions: [assignment],
		});
	}

	return {
		users: {
			users,
			total: rows[0]?.total ?? 0,
		},
		permissions: Array.from(permissionsByUser.values()),
	};
}

export function createAdminAccessRepository(
	dependencies: AdminAccessRepositoryDependencies = {},
): AdminAccessRepository {
	const db = dependencies.db ?? defaultDb;
	const logger = dependencies.logger ?? createLogger("admin.access.repository");

	return {
		async listAccessUsers(
			params: ListAccessUsersParams,
		): Promise<ListAccessUsersResult> {
			try {
				const rows = await fetchAccessUserRows(db, params);
				return buildAccessUsersResult(rows, logger);
			} catch (error) {
				logger.error({
					event: "admin.access.repository.list_access_users_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ ...params }, error),
				});
				throw createDatabaseError("list access users", error, {
					...params,
				});
			}
		},
	};
}
