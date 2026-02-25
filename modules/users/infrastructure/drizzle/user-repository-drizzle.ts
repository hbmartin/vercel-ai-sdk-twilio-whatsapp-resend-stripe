import { and, count, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { type NormalizedEmail, normalizedEmailSchema } from "@/modules/kernel";
import type { UserId } from "@/modules/kernel/domain";
import {
	asUserId,
	createDatabaseError,
	type E164PhoneNumber,
	e164PhoneNumberSchema,
	userNameSchema,
} from "@/modules/kernel/domain";
import {
	getConstraintName,
	getErrorDetail,
	isUniqueConstraintViolation,
	withDatabaseErrorDetails,
} from "@/modules/kernel/infrastructure/db/db-error-details";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db/index";
import { buildLastMessageSubquery } from "@/modules/kernel/infrastructure/db/queries/paged-users-query";
import { queryRowsSchema } from "@/modules/kernel/infrastructure/db/query-rows";
import { user as userTable } from "@/modules/kernel/infrastructure/db/schema";
import type { DbLike } from "@/modules/kernel/infrastructure/db/types";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import { SUBSCRIPTION_STATUSES } from "@/modules/memberships/domain/subscription";
import { buildPagedUsersQuery } from "@/modules/users/infrastructure/drizzle/user-listing-query";
import type {
	CreateUserParams,
	FunnelUserRow,
	ListUsersPaginatedParams,
	ListUsersPaginatedResult,
	UpdateStatusIfCurrentParams,
	UpdateStatusIfCurrentResult,
	UpdateUserParams,
	UpdateUserResult,
	UserRepository,
	UserWithLastMessage,
} from "../../application/ports/user-repository";
import {
	type AuthCredentials,
	type DuplicateUserConflictField,
	DuplicateUserError,
	type ExternalRef,
	type ExternalServiceId,
	type OnboardingRecord,
	onboardingRecordSchema,
	parseUserRecord,
	type User,
	userKindSchema,
	userStatusSchema,
} from "../../domain";
import { TOTP_WINDOW_MS } from "../../domain/totp";

export interface UserRepositoryDependencies {
	db?: DbLike;
	logger?: Logger;
}

const CONSTRAINT_TO_FIELD: Record<string, DuplicateUserConflictField> = {
	User_email_unique: "email",
	User_phone_unique: "phone",
	User_external_identity_unique: "external_identity",
};

const COLUMN_TO_FIELD: Record<string, DuplicateUserConflictField> = {
	email: "email",
	phone: "phone",
	external_source: "external_identity",
	external_ref: "external_identity",
};

const DETAIL_COLUMN_PATTERN = /^Key \((\w+)\)/;
const subscriptionStatusSchema = z.enum(SUBSCRIPTION_STATUSES);

function parseColumnFromDetail(detail: string): string | undefined {
	const match = DETAIL_COLUMN_PATTERN.exec(detail);
	return match?.[1];
}

function resolveConflictField(
	constraintName: string | undefined,
	detail: string | undefined,
): DuplicateUserConflictField {
	if (constraintName && CONSTRAINT_TO_FIELD[constraintName]) {
		return CONSTRAINT_TO_FIELD[constraintName];
	}

	if (detail) {
		const column = parseColumnFromDetail(detail);
		if (column && COLUMN_TO_FIELD[column]) {
			return COLUMN_TO_FIELD[column];
		}
	}

	return "unknown";
}

function mapAuthCredentials(
	row: typeof userTable.$inferSelect,
): AuthCredentials {
	return {
		id: asUserId(row.id),
		email: normalizedEmailSchema.parse(row.email),
		password: row.password ?? null,
		kind: userKindSchema.parse(row.kind),
		totpSecretEncrypted: row.totpSecretEncrypted ?? null,
		isTotpEnabled: row.isTotpEnabled,
		lastTotpUsedAt: row.lastTotpUsedAt ?? null,
	};
}

// Discriminated union narrowing: both branches require explicit `kind`.
// The else branch handles `kind: "internal"`, not a missing `kind`.
function buildCreateValues(
	params: CreateUserParams,
): typeof userTable.$inferInsert {
	if (params.kind === "external") {
		return {
			kind: "external",
			status: params.status ?? "active",
			email: params.email,
			name: params.name,
			phone: params.phone,
			password: null,
			externalSource: params.externalSource,
			externalRef: params.externalRef,
			lastExternalVerificationAt: params.lastExternalVerificationAt,
		};
	}
	return {
		kind: "internal",
		status: params.status ?? "active",
		email: params.email,
		name: params.name,
		phone: params.phone,
		password: params.hashedPassword,
	};
}

function logAndThrowCreateError(params: {
	logger: Logger;
	error: unknown;
	email: NormalizedEmail;
	phone: E164PhoneNumber;
}): never {
	params.logger.error({
		event: "users.repository.create_failed",
		error:
			params.error instanceof Error
				? params.error.message
				: String(params.error),
		exception: params.error instanceof Error ? params.error : undefined,
		details: withDatabaseErrorDetails(
			{ email: params.email, phone: params.phone },
			params.error,
		),
	});
	throw createDatabaseError("create user", params.error, {
		email: params.email,
		phone: params.phone,
	});
}

function buildUserUpdates(
	params: UpdateUserParams,
): Partial<typeof userTable.$inferInsert> {
	const updates: Partial<typeof userTable.$inferInsert> = {};
	if (params.email !== undefined) {
		updates.email = params.email;
	}
	if (params.phone !== undefined) {
		updates.phone = params.phone;
	}
	if (params.name !== undefined) {
		updates.name = params.name;
	}
	if (params.hashedPassword !== undefined) {
		updates.password = params.hashedPassword;
	}
	if (params.lastExternalVerificationAt !== undefined) {
		updates.lastExternalVerificationAt = params.lastExternalVerificationAt;
	}
	if (params.status !== undefined) {
		updates.status = params.status;
	}
	return updates;
}

const updateUserRowSchema = z.object({
	previousId: z.string(),
	previousEmail: normalizedEmailSchema,
	previousPhone: e164PhoneNumberSchema,
	previousName: z.string(),
	previousKind: userKindSchema,
	previousStatus: userStatusSchema,
	previousExternalSource: z.string().nullable(),
	previousExternalRef: z.string().nullable(),
	previousLastExternalVerificationAt: z.coerce.date().nullable(),
	updatedId: z.string(),
	updatedEmail: normalizedEmailSchema,
	updatedPhone: e164PhoneNumberSchema,
	updatedName: z.string(),
	updatedKind: userKindSchema,
	updatedStatus: userStatusSchema,
	updatedExternalSource: z.string().nullable(),
	updatedExternalRef: z.string().nullable(),
	updatedLastExternalVerificationAt: z.coerce.date().nullable(),
});

type UpdateUserRow = z.infer<typeof updateUserRowSchema>;

function mapUpdateUserRow(row: UpdateUserRow): UpdateUserResult {
	return {
		outcome: "updated",
		previous: parseUserRecord({
			id: row.previousId,
			email: row.previousEmail,
			phone: row.previousPhone,
			name: row.previousName,
			kind: row.previousKind,
			status: row.previousStatus,
			externalSource: row.previousExternalSource,
			externalRef: row.previousExternalRef,
			lastExternalVerificationAt: row.previousLastExternalVerificationAt,
		}),
		updated: parseUserRecord({
			id: row.updatedId,
			email: row.updatedEmail,
			phone: row.updatedPhone,
			name: row.updatedName,
			kind: row.updatedKind,
			status: row.updatedStatus,
			externalSource: row.updatedExternalSource,
			externalRef: row.updatedExternalRef,
			lastExternalVerificationAt: row.updatedLastExternalVerificationAt,
		}),
	};
}

function parseUpdateUserRow(result: unknown): UpdateUserRow | null {
	const [row] = queryRowsSchema(updateUserRowSchema).parse(result);
	return row ?? null;
}

async function fetchCurrentUserForUpdate(
	db: DbLike,
	userId: UserId,
): Promise<UpdateUserResult> {
	const [row] = await db
		.select()
		.from(userTable)
		.where(eq(userTable.id, userId))
		.limit(1);

	if (!row) {
		return { outcome: "not_found" };
	}

	const user = parseUserRecord(row);
	return { outcome: "updated", previous: user, updated: user };
}

async function updateUserReturningResult(
	db: DbLike,
	params: UpdateUserParams,
): Promise<UpdateUserResult> {
	// Single statement to return both previous and updated values.
	const result = await db.execute(sql`
		WITH existing AS (
			SELECT
				${userTable.id} AS "id",
				${userTable.email} AS "email",
				${userTable.phone} AS "phone",
				${userTable.name} AS "name",
				${userTable.kind} AS "kind",
				${userTable.status} AS "status",
				${userTable.externalSource} AS "externalSource",
				${userTable.externalRef} AS "externalRef",
				${userTable.lastExternalVerificationAt} AS "lastExternalVerificationAt"
			FROM ${userTable}
			WHERE ${userTable.id} = ${params.id}
		),
			updated AS (
				UPDATE ${userTable}
				SET
					"email" = COALESCE(${params.email ?? null}, "email"),
					"phone" = COALESCE(${params.phone ?? null}, "phone"),
					"name" = COALESCE(${params.name ?? null}, "name"),
					"password" = COALESCE(${params.hashedPassword ?? null}, "password"),
					"last_external_verification_at" = COALESCE(${params.lastExternalVerificationAt?.toISOString() ?? null}, "last_external_verification_at"),
					"status" = COALESCE(${params.status ?? null}, "status")
				WHERE ${userTable.id} = ${params.id}
				-- jscpd:ignore-start
				RETURNING
					${userTable.id} AS "id",
					${userTable.email} AS "email",
					${userTable.phone} AS "phone",
					${userTable.name} AS "name",
					${userTable.kind} AS "kind",
					${userTable.status} AS "status",
					${userTable.externalSource} AS "externalSource",
					${userTable.externalRef} AS "externalRef",
					${userTable.lastExternalVerificationAt} AS "lastExternalVerificationAt"
				-- jscpd:ignore-end
			)
		SELECT
			existing.id AS "previousId",
			existing.email AS "previousEmail",
			existing.phone AS "previousPhone",
			existing.name AS "previousName",
			existing.kind AS "previousKind",
			existing.status AS "previousStatus",
			existing."externalSource" AS "previousExternalSource",
			existing."externalRef" AS "previousExternalRef",
			existing."lastExternalVerificationAt" AS "previousLastExternalVerificationAt",
			updated.id AS "updatedId",
			updated.email AS "updatedEmail",
			updated.phone AS "updatedPhone",
			updated.name AS "updatedName",
			updated.kind AS "updatedKind",
			updated.status AS "updatedStatus",
			updated."externalSource" AS "updatedExternalSource",
			updated."externalRef" AS "updatedExternalRef",
			updated."lastExternalVerificationAt" AS "updatedLastExternalVerificationAt"
		FROM existing
		JOIN updated ON updated.id = existing.id;
	`);

	const row = parseUpdateUserRow(result);
	if (!row) {
		return { outcome: "not_found" };
	}

	return mapUpdateUserRow(row);
}

export function createUserRepository(
	dependencies: UserRepositoryDependencies = {},
): UserRepository {
	const db = dependencies.db ?? defaultDb;
	const logger = dependencies.logger ?? createLogger("users.repository");

	return {
		async getByEmail(email: NormalizedEmail): Promise<User | null> {
			try {
				const [row] = await db
					.select()
					.from(userTable)
					.where(eq(userTable.email, email))
					.limit(1);
				return row ? parseUserRecord(row) : null;
			} catch (error) {
				logger.error({
					event: "users.repository.get_by_email_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ email }, error),
				});
				throw createDatabaseError("get user by email", error, { email });
			}
		},
		async getByPhone(phone: E164PhoneNumber): Promise<User | null> {
			try {
				const [row] = await db
					.select()
					.from(userTable)
					.where(eq(userTable.phone, phone))
					.limit(1);
				return row ? parseUserRecord(row) : null;
			} catch (error) {
				logger.error({
					event: "users.repository.get_by_phone_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ phone }, error),
				});
				throw createDatabaseError("get user by phone", error, { phone });
			}
		},
		async getByExternalRef(
			externalSource: ExternalServiceId,
			externalRef: ExternalRef,
		): Promise<User | null> {
			try {
				const [row] = await db
					.select()
					.from(userTable)
					.where(
						and(
							eq(userTable.externalSource, externalSource),
							eq(userTable.externalRef, externalRef),
						),
					)
					.limit(1);
				return row ? parseUserRecord(row) : null;
			} catch (error) {
				logger.error({
					event: "users.repository.get_by_external_ref_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails(
						{ externalSource, externalRef },
						error,
					),
				});
				throw createDatabaseError("get user by external ref", error, {
					externalSource,
					externalRef,
				});
			}
		},
		async getUsersByExternalRefs(
			externalSource: ExternalServiceId,
			externalRefs: ExternalRef[],
		): Promise<User[]> {
			if (externalRefs.length === 0) {
				return [];
			}

			try {
				const rows = await db
					.select()
					.from(userTable)
					.where(
						and(
							eq(userTable.externalSource, externalSource),
							inArray(userTable.externalRef, externalRefs),
						),
					);
				return rows.map((row) => parseUserRecord(row));
			} catch (error) {
				logger.error({
					event: "users.repository.get_users_by_external_refs_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails(
						{
							externalSource,
							externalRefCount: externalRefs.length,
						},
						error,
					),
				});
				throw createDatabaseError("get users by external refs", error, {
					externalSource,
					externalRefCount: externalRefs.length,
				});
			}
		},
		async getCredentialsByEmail(
			email: string,
		): Promise<AuthCredentials | null> {
			try {
				const [row] = await db
					.select()
					.from(userTable)
					.where(eq(userTable.email, email))
					.limit(1);

				logger.info({
					event: "users.repository.get_credentials_by_email.result",
					details: {
						queryEmail: email,
						found: !!row,
						dbEmail: row?.email,
					},
				});

				return row ? mapAuthCredentials(row) : null;
			} catch (error) {
				logger.error({
					event: "users.repository.get_credentials_by_email_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ email }, error),
				});
				throw createDatabaseError("get credentials by email", error, {
					email,
				});
			}
		},

		async getCredentialsById(id: UserId): Promise<AuthCredentials | null> {
			try {
				const [row] = await db
					.select()
					.from(userTable)
					.where(eq(userTable.id, id))
					.limit(1);

				return row ? mapAuthCredentials(row) : null;
			} catch (error) {
				logger.error({
					event: "users.repository.get_credentials_by_id_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ id }, error),
				});
				throw createDatabaseError("get credentials by id", error, { id });
			}
		},
		async resetTotp(id: UserId): Promise<boolean> {
			try {
				const [row] = await db
					.update(userTable)
					.set({
						totpSecretEncrypted: null,
						isTotpEnabled: false,
						lastTotpUsedAt: null,
					})
					.where(eq(userTable.id, id))
					.returning({ id: userTable.id });
				return Boolean(row);
			} catch (error) {
				logger.error({
					event: "users.repository.reset_totp_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ id }, error),
				});
				throw createDatabaseError("reset user totp", error, { id });
			}
		},
		async setTotp(params: {
			id: UserId;
			encryptedSecret: string;
			lastTotpUsedAt?: Date | undefined;
		}): Promise<boolean> {
			try {
				const [row] = await db
					.update(userTable)
					.set({
						totpSecretEncrypted: params.encryptedSecret,
						isTotpEnabled: true,
						lastTotpUsedAt: params.lastTotpUsedAt ?? null,
					})
					.where(eq(userTable.id, params.id))
					.returning({ id: userTable.id });
				return Boolean(row);
			} catch (error) {
				logger.error({
					event: "users.repository.set_totp_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ id: params.id }, error),
				});
				throw createDatabaseError("set user totp", error, { id: params.id });
			}
		},
		async consumeTotpWindow(params: {
			id: UserId;
			windowStartedAt: Date;
		}): Promise<boolean> {
			const windowEndAt = new Date(
				params.windowStartedAt.getTime() + TOTP_WINDOW_MS,
			);

			try {
				const [row] = await db
					.update(userTable)
					.set({
						lastTotpUsedAt: params.windowStartedAt,
					})
					.where(
						and(
							eq(userTable.id, params.id),
							or(
								isNull(userTable.lastTotpUsedAt),
								lt(userTable.lastTotpUsedAt, params.windowStartedAt),
								gte(userTable.lastTotpUsedAt, windowEndAt),
							),
						),
					)
					.returning({ id: userTable.id });

				return Boolean(row);
			} catch (error) {
				logger.error({
					event: "users.repository.consume_totp_window_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails(
						{
							id: params.id,
							windowStartedAt: params.windowStartedAt.toISOString(),
						},
						error,
					),
				});
				throw createDatabaseError("consume totp window", error, {
					id: params.id,
				});
			}
		},
		async create(params: CreateUserParams): Promise<User> {
			try {
				const values = buildCreateValues(params);
				const [row] = await db.insert(userTable).values(values).returning();
				if (!row) {
					throw createDatabaseError(
						"create user",
						"Insert did not return a row",
						{ email: params.email, phone: params.phone },
					);
				}
				return parseUserRecord(row);
			} catch (error) {
				if (isUniqueConstraintViolation(error)) {
					const constraintName = getConstraintName(error);
					const detail = getErrorDetail(error);
					// biome-ignore lint/nursery/useErrorCause: cause is passed through DuplicateUserError constructor
					throw new DuplicateUserError({
						email: params.email,
						phone: params.phone,
						conflictField: resolveConflictField(constraintName, detail),
						cause: error,
					});
				}
				logAndThrowCreateError({
					logger,
					error,
					email: params.email,
					phone: params.phone,
				});
			}
		},
		async getById(id: UserId): Promise<User | null> {
			try {
				const [row] = await db
					.select()
					.from(userTable)
					.where(eq(userTable.id, id))
					.limit(1);
				return row ? parseUserRecord(row) : null;
			} catch (error) {
				logger.error({
					event: "users.repository.get_by_id_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ id }, error),
				});
				throw createDatabaseError("get user by id", error, { id });
			}
		},
		async update(params: UpdateUserParams): Promise<UpdateUserResult> {
			const updates = buildUserUpdates(params);
			const hasUpdates = Object.keys(updates).length > 0;

			try {
				return hasUpdates
					? await updateUserReturningResult(db, params)
					: await fetchCurrentUserForUpdate(db, params.id);
			} catch (error) {
				logger.error({
					event: "users.repository.update_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ id: params.id }, error),
				});
				throw createDatabaseError("update user", error, { id: params.id });
			}
		},
		async updateStatusIfCurrent(
			params: UpdateStatusIfCurrentParams,
		): Promise<UpdateStatusIfCurrentResult> {
			try {
				const [row] = await db
					.update(userTable)
					.set({ status: params.newStatus })
					.where(
						and(
							eq(userTable.id, params.id),
							inArray(userTable.status, params.expectedCurrentStatuses),
						),
					)
					.returning({ id: userTable.id });

				return row ? { outcome: "updated" } : { outcome: "not_updated" };
			} catch (error) {
				logger.error({
					event: "users.repository.update_status_if_current_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ id: params.id }, error),
				});
				throw createDatabaseError("update status if current", error, {
					id: params.id,
				});
			}
		},
		async delete(id: UserId): Promise<boolean> {
			try {
				const result = await db
					.delete(userTable)
					.where(eq(userTable.id, id))
					.returning({ id: userTable.id });

				return result.length > 0;
			} catch (error) {
				logger.error({
					event: "users.repository.delete_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ id }, error),
				});
				throw createDatabaseError("delete user", error, { id });
			}
		},
		async deleteByIdReturningUser(id: UserId): Promise<User | null> {
			try {
				const [row] = await db
					.delete(userTable)
					.where(eq(userTable.id, id))
					.returning();
				return row ? parseUserRecord(row) : null;
			} catch (error) {
				logger.error({
					event: "users.repository.delete_returning_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ id }, error),
				});
				throw createDatabaseError("delete user returning row", error, { id });
			}
		},
		async countUsers(): Promise<number> {
			try {
				const [stats] = await db
					.select({ count: count(userTable.id) })
					.from(userTable);

				return stats?.count ?? 0;
			} catch (error) {
				logger.error({
					event: "users.repository.count_users_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({}, error),
				});
				throw createDatabaseError("count users", error);
			}
		},

		async listPaginated(
			params: ListUsersPaginatedParams,
		): Promise<ListUsersPaginatedResult> {
			const { page, limit, search, kind } = params;

			try {
				const usersResult = await buildPagedUsersQuery({
					db,
					page,
					limit,
					search,
					kind,
				});

				const users: UserWithLastMessage[] = usersResult.map((row) => ({
					...parseUserRecord(row),
					isTotpEnabled: row.isTotpEnabled,
					lastMessageAt: row.lastMessageAt,
				}));

				return {
					users,
					total: usersResult[0]?.total ?? 0,
				};
			} catch (error) {
				logger.error({
					event: "users.repository.list_paginated_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ page, limit, search }, error),
				});
				throw createDatabaseError("list users paginated", error, {
					page,
					limit,
					search,
				});
			}
		},
		async listExternalUsersForFunnel(): Promise<FunnelUserRow[]> {
			try {
				const lastMessageSubquery = buildLastMessageSubquery(db);

				const rows = await db
					.select({
						id: userTable.id,
						name: userTable.name,
						email: userTable.email,
						phone: userTable.phone,
						status: userTable.status,
						onboardingProfile: userTable.onboardingProfile,
						lastMessageAt: lastMessageSubquery.lastMessageAt,
						subscriptionStatus: sql<string | null>`(
								SELECT ms."status"
								FROM "MembershipSubscription" ms
								WHERE ms."userId" = ${userTable.id}
								ORDER BY ms."createdAt" DESC, ms."id" DESC
								LIMIT 1
							)`.as("subscriptionStatus"),
					})
					.from(userTable)
					.leftJoin(
						lastMessageSubquery,
						eq(userTable.id, lastMessageSubquery.userId),
					)
					.where(eq(userTable.kind, "external"))
					.orderBy(userTable.email);

				return rows.map((row) => ({
					id: asUserId(row.id),
					name: userNameSchema.parse(row.name),
					email: normalizedEmailSchema.parse(row.email),
					phone: e164PhoneNumberSchema.parse(row.phone),
					status: userStatusSchema.parse(row.status),
					onboardingProfile: row.onboardingProfile
						? onboardingRecordSchema.parse(row.onboardingProfile)
						: null,
					lastMessageAt: row.lastMessageAt ?? null,
					subscriptionStatus: row.subscriptionStatus
						? subscriptionStatusSchema.parse(row.subscriptionStatus)
						: null,
				}));
			} catch (error) {
				logger.error({
					event: "users.repository.list_external_users_for_funnel_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({}, error),
				});
				throw createDatabaseError("list external users for funnel", error);
			}
		},
		async saveOnboardingProfile(params: {
			id: UserId;
			onboardingProfile: OnboardingRecord;
			onboardingSummary: string;
		}): Promise<{ outcome: "saved" } | { outcome: "not_found" }> {
			try {
				const [row] = await db
					.update(userTable)
					.set({
						onboardingProfile: params.onboardingProfile,
						onboardingSummary: params.onboardingSummary,
					})
					.where(eq(userTable.id, params.id))
					.returning({ id: userTable.id });
				return row ? { outcome: "saved" } : { outcome: "not_found" };
			} catch (error) {
				logger.error({
					event: "users.repository.save_onboarding_profile_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ id: params.id }, error),
				});
				throw createDatabaseError("save onboarding profile", error, {
					id: params.id,
				});
			}
		},
	};
}
