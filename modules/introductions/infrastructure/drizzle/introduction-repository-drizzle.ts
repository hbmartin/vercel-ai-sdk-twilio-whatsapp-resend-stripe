import { and, eq, inArray, or } from "drizzle-orm";
import type {
	IntroductionRecord,
	IntroductionRepository,
	ReserveIntroductionResult,
} from "@/modules/introductions/application/ports/introduction-repository";
import {
	asIntroductionId,
	asIntroductionRequestId,
} from "@/modules/introductions/domain";
import type { UserId } from "@/modules/kernel/domain";
import { asUserId, createDatabaseError } from "@/modules/kernel/domain";
import { isUniqueConstraintViolation } from "@/modules/kernel/infrastructure/db/db-error-details";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db/index";
import { introduction as introductionTable } from "@/modules/kernel/infrastructure/db/schema";
import { createLogger, type Logger } from "@/modules/kernel/observability";

export interface IntroductionRepositoryDrizzleDependencies {
	db?: typeof defaultDb;
	logger?: Logger;
}

interface UpdateEmailIdParams {
	user1EmailId?: string | undefined;
	user2EmailId?: string | undefined;
}

function mapIntroductionRow(
	row: typeof introductionTable.$inferSelect,
): IntroductionRecord {
	return {
		id: asIntroductionId(row.id),
		requestId: asIntroductionRequestId(row.requestId),
		createdByAdminId: row.createdByAdminId
			? asUserId(row.createdByAdminId)
			: undefined,
		user1Id: asUserId(row.user1Id),
		user2Id: asUserId(row.user2Id),
		aiIntro: row.aiIntro,
		editedIntro: row.editedIntro,
		user1EmailId: row.user1EmailId,
		user2EmailId: row.user2EmailId,
		createdAt: row.createdAt,
		promptVersion: row.promptVersion,
	};
}

async function getConflictIntroducedAt(params: {
	db: typeof defaultDb;
	user1Id: UserId;
	user2Id: UserId;
	error: unknown;
}): Promise<Date> {
	const existing = await params.db
		.select({ createdAt: introductionTable.createdAt })
		.from(introductionTable)
		.where(
			and(
				eq(introductionTable.user1Id, params.user1Id),
				eq(introductionTable.user2Id, params.user2Id),
			),
		)
		.limit(1);

	const introducedAt = existing[0]?.createdAt;
	if (!introducedAt) {
		throw createDatabaseError(
			"resolve conflicting introduction pair",
			params.error,
		);
	}
	return introducedAt;
}

function buildEmailIdUpdates(
	params: UpdateEmailIdParams,
): Partial<typeof introductionTable.$inferInsert> | null {
	const updates: Partial<typeof introductionTable.$inferInsert> = {};
	if (params.user1EmailId !== undefined) {
		updates.user1EmailId = params.user1EmailId;
	}
	if (params.user2EmailId !== undefined) {
		updates.user2EmailId = params.user2EmailId;
	}
	return Object.keys(updates).length > 0 ? updates : null;
}

function buildIntroducedCandidatesWhere(params: {
	requesterUserId: UserId;
	candidateUserIds?: UserId[] | undefined;
}) {
	if (params.candidateUserIds && params.candidateUserIds.length > 0) {
		return or(
			and(
				eq(introductionTable.user1Id, params.requesterUserId),
				inArray(introductionTable.user2Id, params.candidateUserIds),
			),
			and(
				eq(introductionTable.user2Id, params.requesterUserId),
				inArray(introductionTable.user1Id, params.candidateUserIds),
			),
		);
	}

	return or(
		eq(introductionTable.user1Id, params.requesterUserId),
		eq(introductionTable.user2Id, params.requesterUserId),
	);
}

function mapIntroducedCandidateRows(params: {
	rows: Array<{
		user1Id: UserId;
		user2Id: UserId;
		createdAt: Date;
	}>;
	requesterUserId: UserId;
}) {
	return params.rows.map((row) => ({
		candidateUserId:
			row.user1Id === params.requesterUserId ? row.user2Id : row.user1Id,
		introducedAt: row.createdAt,
	}));
}

async function insertIntroductionRow(params: {
	db: typeof defaultDb;
	values: {
		requestId: string;
		createdByAdminId: string;
		user1Id: UserId;
		user2Id: UserId;
		aiIntro: string;
		editedIntro: string;
		promptVersion: number;
	};
}): Promise<typeof introductionTable.$inferSelect> {
	const [created] = await params.db
		.insert(introductionTable)
		.values(params.values)
		.returning();

	if (!created) {
		throw createDatabaseError("reserve introduction pair", "missing row");
	}

	return created;
}

async function handleReserveError(params: {
	error: unknown;
	db: typeof defaultDb;
	logger: Logger;
	user1Id: UserId;
	user2Id: UserId;
}): Promise<ReserveIntroductionResult> {
	if (isUniqueConstraintViolation(params.error)) {
		const introducedAt = await getConflictIntroducedAt({
			db: params.db,
			user1Id: params.user1Id,
			user2Id: params.user2Id,
			error: params.error,
		});
		return {
			outcome: "conflict",
			introducedAt,
		} satisfies ReserveIntroductionResult;
	}

	params.logger.error({
		event: "introductions.repository.reserve_failed",
		error:
			params.error instanceof Error
				? params.error.message
				: String(params.error),
		exception: params.error instanceof Error ? params.error : undefined,
	});
	throw createDatabaseError("reserve introduction pair", params.error);
}

export function createIntroductionRepositoryDrizzle(
	dependencies: IntroductionRepositoryDrizzleDependencies = {},
): IntroductionRepository {
	const db = dependencies.db ?? defaultDb;
	const logger =
		dependencies.logger ?? createLogger("introductions.repository");

	return {
		async reserve(params) {
			try {
				const created = await insertIntroductionRow({
					db,
					values: {
						requestId: params.requestId,
						createdByAdminId: params.createdByAdminId,
						user1Id: params.user1Id,
						user2Id: params.user2Id,
						aiIntro: params.aiIntro,
						editedIntro: params.editedIntro,
						promptVersion: params.promptVersion,
					},
				});

				return {
					outcome: "created",
					introduction: mapIntroductionRow(created),
				} satisfies ReserveIntroductionResult;
			} catch (error) {
				return handleReserveError({
					error,
					db,
					logger,
					user1Id: params.user1Id,
					user2Id: params.user2Id,
				});
			}
		},
		async getByPair(params) {
			try {
				const [row] = await db
					.select()
					.from(introductionTable)
					.where(
						and(
							eq(introductionTable.user1Id, params.user1Id),
							eq(introductionTable.user2Id, params.user2Id),
						),
					)
					.limit(1);
				return row ? mapIntroductionRow(row) : null;
			} catch (error) {
				logger.error({
					event: "introductions.repository.get_by_pair_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("get introduction pair", error);
			}
		},
		async updateEmailIds(params) {
			const updates = buildEmailIdUpdates(params);
			if (!updates) {
				return;
			}

			try {
				await db
					.update(introductionTable)
					.set(updates)
					.where(eq(introductionTable.id, params.introductionId));
			} catch (error) {
				logger.error({
					event: "introductions.repository.update_email_ids_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: { introductionId: params.introductionId },
				});
				throw createDatabaseError("update introduction email IDs", error);
			}
		},
		async updateIntroText(params) {
			try {
				await db
					.update(introductionTable)
					.set({
						aiIntro: params.aiIntro,
						editedIntro: params.editedIntro,
					})
					.where(eq(introductionTable.id, params.introductionId));
			} catch (error) {
				logger.error({
					event: "introductions.repository.update_intro_text_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: { introductionId: params.introductionId },
				});
				throw createDatabaseError("update introduction text", error);
			}
		},
		async listIntroducedCandidatesForRequester(params) {
			try {
				const requesterUserId = params.requesterUserId;
				const whereClause = buildIntroducedCandidatesWhere({
					requesterUserId,
					candidateUserIds: params.candidateUserIds,
				});
				const rows = await db
					.select({
						user1Id: introductionTable.user1Id,
						user2Id: introductionTable.user2Id,
						createdAt: introductionTable.createdAt,
					})
					.from(introductionTable)
					.where(whereClause);

				return mapIntroducedCandidateRows({
					rows: rows.map((row) => ({
						user1Id: asUserId(row.user1Id),
						user2Id: asUserId(row.user2Id),
						createdAt: row.createdAt,
					})),
					requesterUserId,
				});
			} catch (error) {
				logger.error({
					event: "introductions.repository.list_introduced_candidates_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: { requesterUserId: params.requesterUserId },
				});
				throw createDatabaseError("list introduced candidates", error);
			}
		},
	};
}
