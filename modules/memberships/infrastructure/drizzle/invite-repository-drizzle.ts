import {
	and,
	count,
	desc,
	eq,
	ilike,
	isNull,
	or,
	type SQL,
	sql,
} from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import { type NormalizedEmail, normalizedEmailSchema } from "@/modules/kernel";
import {
	asUserId,
	createDatabaseError,
	e164PhoneNumberSchema,
	getErrorMessage,
	toUserName,
	type UserId,
	userStatusSchema,
} from "@/modules/kernel/domain";
import { withDatabaseErrorDetails } from "@/modules/kernel/infrastructure/db/db-error-details";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db/index";
import { queryRowsSchema } from "@/modules/kernel/infrastructure/db/query-rows";
import {
	membershipInvite,
	user,
} from "@/modules/kernel/infrastructure/db/schema";
import { escapeLikePattern } from "@/modules/kernel/infrastructure/db/sql/escape-like-pattern";
import type { DbClient } from "@/modules/kernel/infrastructure/db/types";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type {
	CreateInviteParams,
	InviteListParams,
	InviteListResult,
	InviteRepository,
	MarkInviteCompletedParams,
	UpdateInviteStripeSessionParams,
	UpdateInviteStripeSessionResult,
} from "../../application/ports/invite-repository";
import type {
	MembershipInvite,
	MembershipInviteListItem,
	MembershipInviteWithToken,
} from "../../domain";
import {
	asInviteId,
	asInviteToken,
	asStripeCheckoutSessionId,
	asStripeCustomerId,
	type InviteId,
	type InviteToken,
	SUBSCRIPTION_STATUSES,
} from "../../domain";
import { hashInviteToken } from "../invite-token-hash";

const TOKEN_LENGTH = 48;

export interface InviteRepositoryDependencies {
	db?: DbClient;
	logger?: Logger;
}

interface InviteJoinedRow {
	id: string;
	token: string;
	tokenHash: string;
	userId: string;
	stripeCustomerId: string | null;
	stripeCheckoutSessionId: string | null;
	trialDaysOverride: number | null;
	expiresAt: Date | null;
	completedAt: Date | null;
	revokedAt: Date | null;
	createdAt: Date;
	createdBy: string | null;
	userEmail: string;
	userName: string;
	userPhone: string;
	userStatus: string;
}

function inviteFromUpdatedRow(params: {
	row: { id: string } | undefined;
	fetchInviteById: (id: InviteId) => Promise<MembershipInvite | null>;
}): Promise<MembershipInvite | null> {
	if (!params.row) {
		return Promise.resolve(null);
	}

	return params.fetchInviteById(asInviteId(params.row.id));
}

function mapRowToInvite(row: InviteJoinedRow): MembershipInvite {
	return {
		id: asInviteId(row.id),
		userId: asUserId(row.userId),
		email: normalizedEmailSchema.parse(row.userEmail),
		name: toUserName(row.userName),
		phone: e164PhoneNumberSchema.parse(row.userPhone),
		status: userStatusSchema.parse(row.userStatus),
		stripeCustomerId: row.stripeCustomerId
			? asStripeCustomerId(row.stripeCustomerId)
			: null,
		stripeCheckoutSessionId: row.stripeCheckoutSessionId
			? asStripeCheckoutSessionId(row.stripeCheckoutSessionId)
			: null,
		trialDaysOverride: row.trialDaysOverride,
		expiresAt: row.expiresAt,
		completedAt: row.completedAt,
		revokedAt: row.revokedAt,
		createdAt: row.createdAt,
		createdBy: row.createdBy ? asUserId(row.createdBy) : null,
	};
}

function mapRowToInviteWithToken(
	row: InviteJoinedRow,
): MembershipInviteWithToken {
	return {
		...mapRowToInvite(row),
		token: asInviteToken(row.token),
	};
}

const inviteSelect = {
	id: membershipInvite.id,
	token: membershipInvite.token,
	tokenHash: membershipInvite.tokenHash,
	userId: membershipInvite.userId,
	stripeCustomerId: membershipInvite.stripeCustomerId,
	stripeCheckoutSessionId: membershipInvite.stripeCheckoutSessionId,
	trialDaysOverride: membershipInvite.trialDaysOverride,
	expiresAt: membershipInvite.expiresAt,
	completedAt: membershipInvite.completedAt,
	revokedAt: membershipInvite.revokedAt,
	createdAt: membershipInvite.createdAt,
	createdBy: membershipInvite.createdBy,
	userEmail: user.email,
	userName: user.name,
	userPhone: user.phone,
	userStatus: user.status,
};

const subscriptionStatusSchema = z.enum(SUBSCRIPTION_STATUSES);
const inviteOnboardingCompletionSchema = z.boolean();

interface InviteListJoinedRow extends InviteJoinedRow {
	hasCompletedOnboarding: boolean;
	latestSubscriptionStatus: string | null;
}

const inviteListSelect = {
	...inviteSelect,
	hasCompletedOnboarding: sql<boolean>`(
		${user.onboardingProfile} IS NOT NULL
		AND ${user.onboardingSummary} IS NOT NULL
		AND ${user.onboardingSummary} != ''
	)`.as("hasCompletedOnboarding"),
	latestSubscriptionStatus: sql<string | null>`COALESCE(
		(SELECT ms."status" FROM "MembershipSubscription" ms
		 WHERE ms."inviteId" = ${membershipInvite.id}
		 ORDER BY ms."updatedAt" DESC LIMIT 1),
		(SELECT ms."status" FROM "MembershipSubscription" ms
		 WHERE ms."userId" = ${membershipInvite.userId}
		 ORDER BY ms."updatedAt" DESC LIMIT 1)
	)`.as("latestSubscriptionStatus"),
};

function mapRowToInviteListItem(
	row: InviteListJoinedRow,
): MembershipInviteListItem {
	return {
		...mapRowToInvite(row),
		hasCompletedOnboarding: inviteOnboardingCompletionSchema.parse(
			row.hasCompletedOnboarding,
		),
		latestSubscriptionStatus: row.latestSubscriptionStatus
			? subscriptionStatusSchema.parse(row.latestSubscriptionStatus)
			: null,
	};
}

const updateStripeSessionOutcomeSchema = z.object({
	outcome: z.enum([
		"updated",
		"invite_not_found",
		"checkout_session_already_set",
		"expected_previous_session_mismatch",
	]),
	existingStripeCheckoutSessionId: z.string().nullable(),
	updatedStripeCustomerId: z.string().nullable(),
});

type UpdateStripeSessionOutcomeRow = z.infer<
	typeof updateStripeSessionOutcomeSchema
>;

function mapUpdateStripeSessionResult(
	row: UpdateStripeSessionOutcomeRow,
): UpdateInviteStripeSessionResult {
	const existingStripeCheckoutSessionId = row.existingStripeCheckoutSessionId
		? asStripeCheckoutSessionId(row.existingStripeCheckoutSessionId)
		: null;
	switch (row.outcome) {
		case "updated":
			return {
				outcome: "updated",
				stripeCustomerId: row.updatedStripeCustomerId
					? asStripeCustomerId(row.updatedStripeCustomerId)
					: null,
			};
		case "invite_not_found":
			return {
				outcome: "not_updated",
				reason: "invite_not_found",
				existingStripeCheckoutSessionId: null,
			};
		case "checkout_session_already_set":
			return {
				outcome: "not_updated",
				reason: "checkout_session_already_set",
				existingStripeCheckoutSessionId,
			};
		case "expected_previous_session_mismatch":
			return {
				outcome: "not_updated",
				reason: "expected_previous_session_mismatch",
				existingStripeCheckoutSessionId,
			};
	}
}

function executeUpdateStripeSessionQuery(params: {
	db: DbClient;
	updateParams: UpdateInviteStripeSessionParams;
}): Promise<unknown> {
	const { expectedPreviousSessionId } = params.updateParams;

	const updateCondition = expectedPreviousSessionId
		? sql`AND "stripeCheckoutSessionId" = ${expectedPreviousSessionId}`
		: sql`AND "stripeCheckoutSessionId" IS NULL`;

	const failureOutcome = expectedPreviousSessionId
		? "expected_previous_session_mismatch"
		: "checkout_session_already_set";

	return params.db.execute(sql`
		WITH updated AS (
			UPDATE "MembershipInvite"
			SET
				"stripeCheckoutSessionId" = ${params.updateParams.stripeCheckoutSessionId},
				"stripeCustomerId" = COALESCE(${params.updateParams.stripeCustomerId ?? null}, "stripeCustomerId")
			WHERE
				"id" = ${params.updateParams.inviteId}
				${updateCondition}
			RETURNING "stripeCustomerId" AS "updatedStripeCustomerId"
		),
		current AS (
			SELECT "stripeCheckoutSessionId" AS "existingStripeCheckoutSessionId"
			FROM "MembershipInvite"
			WHERE "id" = ${params.updateParams.inviteId}
			LIMIT 1
		)
		SELECT
			CASE
				WHEN EXISTS (SELECT 1 FROM updated) THEN 'updated'
				WHEN NOT EXISTS (SELECT 1 FROM current) THEN 'invite_not_found'
				ELSE ${failureOutcome}
			END AS "outcome",
			(SELECT "existingStripeCheckoutSessionId" FROM current LIMIT 1) AS "existingStripeCheckoutSessionId",
			(SELECT "updatedStripeCustomerId" FROM updated LIMIT 1) AS "updatedStripeCustomerId";
	`);
}

function buildInviteListWhereClause(
	filters: InviteListParams["filters"] | undefined,
): SQL | undefined {
	const conditions: SQL[] = [];

	if (filters?.status) {
		conditions.push(eq(user.status, filters.status));
	}
	if (filters?.email) {
		conditions.push(ilike(user.email, `%${escapeLikePattern(filters.email)}%`));
	}
	// jscpd:ignore-start
	if (filters?.phone) {
		conditions.push(ilike(user.phone, `%${escapeLikePattern(filters.phone)}%`));
	}
	if (filters?.search) {
		const escaped = escapeLikePattern(filters.search);
		const emailCondition = ilike(user.email, `%${escaped}%`);
		const phoneCondition = ilike(user.phone, `%${escaped}%`);
		const nameCondition = ilike(user.name, `%${escaped}%`);
		conditions.push(
			sql`(${emailCondition} OR ${phoneCondition} OR ${nameCondition})`,
		);
	}
	// jscpd:ignore-end

	if (conditions.length === 0) {
		return undefined;
	}

	return and(...conditions);
}

function requireInviteInsertRow(
	row: typeof membershipInvite.$inferSelect | undefined,
	params: { userId: string },
): typeof membershipInvite.$inferSelect {
	if (!row) {
		throw createDatabaseError(
			"create invite",
			"Insert did not return a row",
			params,
		);
	}
	return row;
}

function logInviteCreateFailure(
	logger: Logger,
	params: { userId: string },
	error: unknown,
): void {
	logger.error({
		event: "memberships.invite_repository.create_failed",
		error: getErrorMessage(error),
		exception: error instanceof Error ? error : undefined,
		details: withDatabaseErrorDetails(params, error),
	});
}

export function createInviteRepository(
	dependencies: InviteRepositoryDependencies = {},
): InviteRepository {
	const db = dependencies.db ?? defaultDb;
	const logger =
		dependencies.logger ?? createLogger("memberships.invite_repository");

	async function fetchInviteById(
		id: InviteId,
	): Promise<MembershipInvite | null> {
		const [row] = await db
			.select(inviteSelect)
			.from(membershipInvite)
			.innerJoin(user, eq(membershipInvite.userId, user.id))
			.where(eq(membershipInvite.id, id))
			.limit(1);

		return row ? mapRowToInvite(row) : null;
	}

	return {
		async create(
			params: CreateInviteParams,
		): Promise<MembershipInviteWithToken> {
			const token = asInviteToken(nanoid(TOKEN_LENGTH));
			const tokenHash = hashInviteToken(token);
			try {
				const [row] = await db
					.insert(membershipInvite)
					.values({
						token,
						tokenHash,
						userId: params.userId,
						expiresAt: params.expiresAt,
						createdBy: params.createdBy ?? null,
						stripeCustomerId: params.stripeCustomerId ?? null,
						trialDaysOverride: params.trialDaysOverride ?? null,
					})
					.returning();

				const inviteRow = requireInviteInsertRow(row, {
					userId: params.userId,
				});
				const inviteId = asInviteId(inviteRow.id);
				const invite = await fetchInviteById(inviteId);
				if (!invite) {
					throw createDatabaseError(
						"create invite",
						"Created invite row not found",
						{ inviteId },
					);
				}

				return {
					...invite,
					token,
				};
			} catch (error) {
				logInviteCreateFailure(logger, { userId: params.userId }, error);
				throw createDatabaseError("create invite", error, {
					userId: params.userId,
				});
			}
		},

		async getById(id: InviteId): Promise<MembershipInvite | null> {
			try {
				return await fetchInviteById(id);
			} catch (error) {
				logger.error({
					event: "memberships.invite_repository.get_by_id_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ id }, error),
				});
				throw createDatabaseError("get invite by id", error, { id });
			}
		},

		async getByToken(
			token: InviteToken,
		): Promise<MembershipInviteWithToken | null> {
			const tokenHash = hashInviteToken(token);
			try {
				const [row] = await db
					.select(inviteSelect)
					.from(membershipInvite)
					.innerJoin(user, eq(membershipInvite.userId, user.id))
					.where(eq(membershipInvite.tokenHash, tokenHash))
					.limit(1);
				if (!row) {
					return null;
				}

				return {
					...mapRowToInvite(row),
					token,
				};
			} catch (error) {
				logger.error({
					event: "memberships.invite_repository.get_by_token_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ tokenHash }, error),
				});
				throw createDatabaseError("get invite by token", error, {
					tokenHash,
				});
			}
		},

		async getLatestByUserId(
			userId: UserId,
		): Promise<MembershipInviteWithToken | null> {
			try {
				const [row] = await db
					.select(inviteSelect)
					.from(membershipInvite)
					.innerJoin(user, eq(membershipInvite.userId, user.id))
					.where(eq(membershipInvite.userId, userId))
					.orderBy(desc(membershipInvite.createdAt))
					.limit(1);
				return row ? mapRowToInviteWithToken(row) : null;
			} catch (error) {
				logger.error({
					event: "memberships.invite_repository.get_latest_by_user_id_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ userId }, error),
				});
				throw createDatabaseError("get latest invite by user id", error, {
					userId,
				});
			}
		},

		async getByEmail(email: NormalizedEmail): Promise<MembershipInvite | null> {
			try {
				const [row] = await db
					.select(inviteSelect)
					.from(membershipInvite)
					.innerJoin(user, eq(membershipInvite.userId, user.id))
					.where(
						and(
							eq(user.email, email),
							or(
								// Must match isPendingPaymentUserStatus predicate
								eq(user.status, "pre_payment"),
								eq(user.status, "payment_link_sending"),
								eq(user.status, "payment_link_sent"),
							),
						),
					)
					.orderBy(desc(membershipInvite.createdAt))
					.limit(1);
				return row ? mapRowToInvite(row) : null;
			} catch (error) {
				logger.error({
					event: "memberships.invite_repository.get_by_email_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ email }, error),
				});
				throw createDatabaseError("get invite by email", error, { email });
			}
		},

		async list(params: InviteListParams = {}): Promise<InviteListResult> {
			const { filters, limit = 50, offset = 0 } = params;

			try {
				const whereClause = buildInviteListWhereClause(filters);

				const [countResult, invites] = await Promise.all([
					db
						.select({ count: count() })
						.from(membershipInvite)
						.innerJoin(user, eq(membershipInvite.userId, user.id))
						.where(whereClause),
					db
						.select(inviteListSelect)
						.from(membershipInvite)
						.innerJoin(user, eq(membershipInvite.userId, user.id))
						.where(whereClause)
						.orderBy(sql`${membershipInvite.createdAt} DESC`)
						.limit(limit)
						.offset(offset),
				]);

				return {
					invites: invites.map(mapRowToInviteListItem),
					total: Number(countResult[0]?.count ?? 0),
				};
			} catch (error) {
				logger.error({
					event: "memberships.invite_repository.list_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ filters, limit, offset }, error),
				});
				throw createDatabaseError("list invites", error, {
					filters,
					limit,
					offset,
				});
			}
		},

		async revoke(
			id: InviteId,
			revokedAt: Date,
		): Promise<MembershipInvite | null> {
			try {
				const [row] = await db
					.update(membershipInvite)
					.set({ revokedAt })
					.where(
						and(
							eq(membershipInvite.id, id),
							isNull(membershipInvite.revokedAt),
							isNull(membershipInvite.completedAt),
						),
					)
					.returning();
				return inviteFromUpdatedRow({
					row,
					fetchInviteById,
				});
			} catch (error) {
				logger.error({
					event: "memberships.invite_repository.revoke_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ id }, error),
				});
				throw createDatabaseError("revoke invite", error, { id });
			}
		},

		async markCompleted(
			params: MarkInviteCompletedParams,
		): Promise<MembershipInvite | null> {
			try {
				const [row] = await db
					.update(membershipInvite)
					.set({
						completedAt: params.completedAt,
					})
					.where(eq(membershipInvite.id, params.inviteId))
					.returning();
				return inviteFromUpdatedRow({
					row,
					fetchInviteById,
				});
			} catch (error) {
				logger.error({
					event: "memberships.invite_repository.mark_completed_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails(
						{ inviteId: params.inviteId },
						error,
					),
				});
				throw createDatabaseError("mark invite completed", error, {
					inviteId: params.inviteId,
				});
			}
		},

		async updateStripeSession(
			params: UpdateInviteStripeSessionParams,
		): Promise<UpdateInviteStripeSessionResult> {
			try {
				const queryResult = await executeUpdateStripeSessionQuery({
					db,
					updateParams: params,
				});

				const [row] = queryRowsSchema(updateStripeSessionOutcomeSchema).parse(
					queryResult,
				);
				if (!row) {
					throw createDatabaseError(
						"update invite stripe session",
						"Update result did not return a row",
						{ inviteId: params.inviteId },
					);
				}
				return mapUpdateStripeSessionResult(row);
			} catch (error) {
				logger.error({
					event: "memberships.invite_repository.update_stripe_session_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails(
						{ inviteId: params.inviteId },
						error,
					),
				});
				throw createDatabaseError("update invite stripe session", error, {
					inviteId: params.inviteId,
				});
			}
		},

		async markExpired(id: InviteId): Promise<MembershipInvite | null> {
			try {
				const [row] = await db
					.update(membershipInvite)
					.set({
						expiresAt: sql`NOW()`,
					})
					.where(
						and(
							eq(membershipInvite.id, id),
							isNull(membershipInvite.completedAt),
							isNull(membershipInvite.revokedAt),
						),
					)
					.returning();
				return inviteFromUpdatedRow({
					row,
					fetchInviteById,
				});
			} catch (error) {
				logger.error({
					event: "memberships.invite_repository.mark_expired_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ id }, error),
				});
				throw createDatabaseError("mark invite expired", error, { id });
			}
		},
	};
}
