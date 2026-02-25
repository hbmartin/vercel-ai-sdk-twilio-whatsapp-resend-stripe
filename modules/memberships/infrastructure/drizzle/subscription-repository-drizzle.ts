import {
	and,
	count,
	desc,
	eq,
	ilike,
	inArray,
	or,
	type SQL,
	sql,
} from "drizzle-orm";
import type { Clock, NormalizedEmail } from "@/modules/kernel";
import type { UserId } from "@/modules/kernel/domain";
import {
	asUserId,
	createDatabaseError,
	getErrorMessage,
} from "@/modules/kernel/domain";
import { withDatabaseErrorDetails } from "@/modules/kernel/infrastructure/db/db-error-details";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db/index";
import {
	membershipSubscription,
	user,
} from "@/modules/kernel/infrastructure/db/schema";
import { escapeLikePattern } from "@/modules/kernel/infrastructure/db/sql/escape-like-pattern";
import type { DbClient } from "@/modules/kernel/infrastructure/db/types";
import { getDefaultClock } from "@/modules/kernel/infrastructure/default-ports";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type {
	CreateSubscriptionParams,
	SubscriptionListParams,
	SubscriptionListResult,
	SubscriptionRepository,
	SubscriptionWithUser,
	UpdateSubscriptionParams,
} from "../../application/ports/subscription-repository";
import type { MembershipSubscription, SubscriptionStatus } from "../../domain";
import {
	asInviteId,
	asMembershipSubscriptionId,
	asMembershipTierId,
	asStripeCustomerId,
	asStripeSubscriptionId,
	type MembershipSubscriptionId,
	type StripeSubscriptionId,
} from "../../domain";

export interface SubscriptionRepositoryDependencies {
	db?: DbClient;
	logger?: Logger;
	clock?: Clock;
}

function mapRowToSubscription(
	row: typeof membershipSubscription.$inferSelect,
): MembershipSubscription {
	return {
		id: asMembershipSubscriptionId(row.id),
		userId: asUserId(row.userId),
		inviteId: row.inviteId ? asInviteId(row.inviteId) : null,
		stripeSubscriptionId: asStripeSubscriptionId(row.stripeSubscriptionId),
		stripeCustomerId: asStripeCustomerId(row.stripeCustomerId),
		stripeInvoiceId: row.stripeInvoiceId,
		stripeInvoiceUrl: row.stripeInvoiceUrl,
		status: row.status as SubscriptionStatus,
		tierId: asMembershipTierId(row.tierId),
		currentPeriodStart: row.currentPeriodStart,
		currentPeriodEnd: row.currentPeriodEnd,
		trialEnd: row.trialEnd,
		canceledAt: row.canceledAt,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
	};
}

type SubscriptionWithUserRow = typeof membershipSubscription.$inferSelect & {
	userEmail: string;
	userPhone: string;
};

function mapRowToSubscriptionWithUser(
	row: SubscriptionWithUserRow,
): SubscriptionWithUser {
	return {
		...mapRowToSubscription(row),
		userEmail: row.userEmail,
		userPhone: row.userPhone,
	};
}

function requireSubscriptionRow(
	row: typeof membershipSubscription.$inferSelect | undefined,
	id: MembershipSubscriptionId,
): typeof membershipSubscription.$inferSelect {
	if (!row) {
		throw createDatabaseError(
			"create subscription",
			"Insert did not return a row",
			{ id },
		);
	}
	return row;
}

function logSubscriptionCreateFailure(
	logger: Logger,
	id: MembershipSubscriptionId,
	error: unknown,
): void {
	logger.error({
		event: "memberships.subscription_repository.create_failed",
		error: getErrorMessage(error),
		exception: error instanceof Error ? error : undefined,
		details: withDatabaseErrorDetails({ id }, error),
	});
}

const ACTIVE_STATUSES: SubscriptionStatus[] = ["trialing", "active"];

const subscriptionSelectFields = {
	id: membershipSubscription.id,
	userId: membershipSubscription.userId,
	inviteId: membershipSubscription.inviteId,
	stripeSubscriptionId: membershipSubscription.stripeSubscriptionId,
	stripeCustomerId: membershipSubscription.stripeCustomerId,
	stripeInvoiceId: membershipSubscription.stripeInvoiceId,
	stripeInvoiceUrl: membershipSubscription.stripeInvoiceUrl,
	status: membershipSubscription.status,
	tierId: membershipSubscription.tierId,
	currentPeriodStart: membershipSubscription.currentPeriodStart,
	currentPeriodEnd: membershipSubscription.currentPeriodEnd,
	trialEnd: membershipSubscription.trialEnd,
	canceledAt: membershipSubscription.canceledAt,
	createdAt: membershipSubscription.createdAt,
	updatedAt: membershipSubscription.updatedAt,
};

function buildSubscriptionUpdates(
	params: UpdateSubscriptionParams,
	now: Date,
): Partial<typeof membershipSubscription.$inferInsert> {
	const updates: Partial<typeof membershipSubscription.$inferInsert> = {
		updatedAt: now,
	};

	if (params.status !== undefined) {
		updates.status = params.status;
	}
	if (params.stripeInvoiceId !== undefined) {
		updates.stripeInvoiceId = params.stripeInvoiceId;
	}
	if (params.stripeInvoiceUrl !== undefined) {
		updates.stripeInvoiceUrl = params.stripeInvoiceUrl;
	}
	if (params.currentPeriodStart !== undefined) {
		updates.currentPeriodStart = params.currentPeriodStart;
	}
	if (params.currentPeriodEnd !== undefined) {
		updates.currentPeriodEnd = params.currentPeriodEnd;
	}
	if (params.trialEnd !== undefined) {
		updates.trialEnd = params.trialEnd;
	}
	if (params.canceledAt !== undefined) {
		updates.canceledAt = params.canceledAt;
	}

	return updates;
}

export function createSubscriptionRepository(
	dependencies: SubscriptionRepositoryDependencies = {},
): SubscriptionRepository {
	const db = dependencies.db ?? defaultDb;
	const logger =
		dependencies.logger ?? createLogger("memberships.subscription_repository");
	const clock = dependencies.clock ?? getDefaultClock();

	return {
		async create(
			params: CreateSubscriptionParams,
		): Promise<MembershipSubscription> {
			try {
				const now = clock.now();
				const [row] = await db
					.insert(membershipSubscription)
					.values({
						id: params.id,
						userId: params.userId,
						inviteId: params.inviteId ?? null,
						stripeSubscriptionId: params.stripeSubscriptionId,
						stripeCustomerId: params.stripeCustomerId,
						stripeInvoiceId: params.stripeInvoiceId ?? null,
						stripeInvoiceUrl: params.stripeInvoiceUrl ?? null,
						status: params.status,
						tierId: params.tierId,
						currentPeriodStart: params.currentPeriodStart ?? null,
						currentPeriodEnd: params.currentPeriodEnd ?? null,
						trialEnd: params.trialEnd ?? null,
						createdAt: now,
						updatedAt: now,
					})
					.returning();
				const subscriptionRow = requireSubscriptionRow(row, params.id);
				return mapRowToSubscription(subscriptionRow);
			} catch (error) {
				logSubscriptionCreateFailure(logger, params.id, error);
				throw createDatabaseError("create subscription", error, {
					id: params.id,
				});
			}
		},

		async getById(
			id: MembershipSubscriptionId,
		): Promise<MembershipSubscription | null> {
			try {
				const [row] = await db
					.select()
					.from(membershipSubscription)
					.where(eq(membershipSubscription.id, id))
					.limit(1);
				return row ? mapRowToSubscription(row) : null;
			} catch (error) {
				logger.error({
					event: "memberships.subscription_repository.get_by_id_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ id }, error),
				});
				throw createDatabaseError("get subscription by id", error, { id });
			}
		},

		async getByStripeSubscriptionId(
			stripeSubscriptionId: StripeSubscriptionId,
		): Promise<MembershipSubscription | null> {
			try {
				const [row] = await db
					.select()
					.from(membershipSubscription)
					.where(
						eq(
							membershipSubscription.stripeSubscriptionId,
							stripeSubscriptionId,
						),
					)
					.limit(1);
				return row ? mapRowToSubscription(row) : null;
			} catch (error) {
				logger.error({
					event:
						"memberships.subscription_repository.get_by_stripe_subscription_id_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ stripeSubscriptionId }, error),
				});
				throw createDatabaseError(
					"get subscription by stripe subscription id",
					error,
					{ stripeSubscriptionId },
				);
			}
		},

		async getByUserId(userId: UserId): Promise<MembershipSubscription | null> {
			try {
				const [row] = await db
					.select()
					.from(membershipSubscription)
					.where(eq(membershipSubscription.userId, userId))
					.orderBy(desc(membershipSubscription.createdAt))
					.limit(1);
				return row ? mapRowToSubscription(row) : null;
			} catch (error) {
				logger.error({
					event: "memberships.subscription_repository.get_by_user_id_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ userId }, error),
				});
				throw createDatabaseError("get subscription by user id", error, {
					userId,
				});
			}
		},

		async getActiveByEmail(
			email: NormalizedEmail,
		): Promise<MembershipSubscription | null> {
			try {
				const [row] = await db
					.select(subscriptionSelectFields)
					.from(membershipSubscription)
					.innerJoin(user, eq(membershipSubscription.userId, user.id))
					.where(
						and(
							eq(user.email, email),
							inArray(membershipSubscription.status, ACTIVE_STATUSES),
						),
					)
					.limit(1);
				return row ? mapRowToSubscription(row) : null;
			} catch (error) {
				logger.error({
					event:
						"memberships.subscription_repository.get_active_by_email_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ email }, error),
				});
				throw createDatabaseError("get active subscription by email", error, {
					email,
				});
			}
		},

		async update(
			id: MembershipSubscriptionId,
			params: UpdateSubscriptionParams,
		): Promise<MembershipSubscription | null> {
			try {
				const updates = buildSubscriptionUpdates(params, clock.now());

				const [row] = await db
					.update(membershipSubscription)
					.set(updates)
					.where(eq(membershipSubscription.id, id))
					.returning();
				return row ? mapRowToSubscription(row) : null;
			} catch (error) {
				logger.error({
					event: "memberships.subscription_repository.update_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ id }, error),
				});
				throw createDatabaseError("update subscription", error, { id });
			}
		},

		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: query builder with multiple filter combinations
		async list(
			params: SubscriptionListParams = {},
		): Promise<SubscriptionListResult> {
			const { filters, limit = 50, offset = 0 } = params;

			try {
				const conditions: (SQL | undefined)[] = [];

				if (filters?.status) {
					conditions.push(eq(membershipSubscription.status, filters.status));
				}

				if (filters?.tierId) {
					conditions.push(eq(membershipSubscription.tierId, filters.tierId));
				}

				if (filters?.email) {
					conditions.push(
						ilike(user.email, `%${escapeLikePattern(filters.email)}%`),
					);
				}

				if (filters?.phone) {
					conditions.push(
						ilike(user.phone, `%${escapeLikePattern(filters.phone)}%`),
					);
				}

				if (filters?.search) {
					const escaped = escapeLikePattern(filters.search);
					conditions.push(
						or(
							ilike(user.email, `%${escaped}%`),
							ilike(user.phone, `%${escaped}%`),
						),
					);
				}

				const whereClause =
					conditions.length > 0 ? and(...conditions) : undefined;

				const [countResult, subscriptions] = await Promise.all([
					db
						.select({ count: count() })
						.from(membershipSubscription)
						.innerJoin(user, eq(membershipSubscription.userId, user.id))
						.where(whereClause),
					db
						.select({
							...subscriptionSelectFields,
							userEmail: user.email,
							userPhone: user.phone,
						})
						.from(membershipSubscription)
						.innerJoin(user, eq(membershipSubscription.userId, user.id))
						.where(whereClause)
						.orderBy(sql`${membershipSubscription.createdAt} DESC`)
						.limit(limit)
						.offset(offset),
				]);

				return {
					subscriptions: subscriptions.map(mapRowToSubscriptionWithUser),
					total: Number(countResult[0]?.count ?? 0),
				};
			} catch (error) {
				logger.error({
					event: "memberships.subscription_repository.list_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ filters, limit, offset }, error),
				});
				throw createDatabaseError("list subscriptions", error, {
					filters,
					limit,
					offset,
				});
			}
		},
	};
}
