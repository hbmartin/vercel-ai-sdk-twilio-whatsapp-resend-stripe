import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type {
	IntroductionRequestDetail,
	IntroductionRequestListItem,
	IntroductionRequestRecord,
	IntroductionRequestRepository,
} from "@/modules/introductions/application/ports/introduction-request-repository";
import { summarizeRequest } from "@/modules/introductions/application/summarize-request";
import {
	asIntroductionRequestId,
	introductionOriginalMessagesSchema,
	introductionStructuredCriteriaSchema,
} from "@/modules/introductions/domain";
import { asUserId, createDatabaseError } from "@/modules/kernel/domain";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db";
import {
	introductionRequest as introductionRequestTable,
	introduction as introductionTable,
	user as userTable,
} from "@/modules/kernel/infrastructure/db/schema";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import { mapUserRow } from "./map-user-row";

export interface IntroductionRequestRepositoryDrizzleDependencies {
	db?: typeof defaultDb;
	logger?: Logger;
}

function mapRequestRow(
	row: typeof introductionRequestTable.$inferSelect,
	logger: Logger,
): IntroductionRequestRecord {
	const originalMessages = introductionOriginalMessagesSchema.safeParse(
		row.originalMessages,
	);
	if (!originalMessages.success) {
		logger.warn({
			event: "introductions.requests.parse_failed",
			details: {
				rowId: row.id,
				field: "originalMessages",
				error: originalMessages.error,
			},
		});
	}

	const structuredCriteria = introductionStructuredCriteriaSchema.safeParse(
		row.structuredCriteria,
	);
	if (!structuredCriteria.success) {
		logger.warn({
			event: "introductions.requests.parse_failed",
			details: {
				rowId: row.id,
				field: "structuredCriteria",
				error: structuredCriteria.error,
			},
		});
	}

	return {
		id: asIntroductionRequestId(row.id),
		requesterUserId: asUserId(row.requesterUserId),
		originalMessages: originalMessages.success ? originalMessages.data : [],
		structuredCriteria: structuredCriteria.success
			? structuredCriteria.data
			: {},
		notes: row.notes,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
	};
}

async function findIntroductionRequestById(params: {
	db: typeof defaultDb;
	requestId: string;
}): Promise<typeof introductionRequestTable.$inferSelect | undefined> {
	const [requestRow] = await params.db
		.select()
		.from(introductionRequestTable)
		.where(eq(introductionRequestTable.id, params.requestId))
		.limit(1);
	return requestRow;
}

async function findRequesterById(params: {
	db: typeof defaultDb;
	requesterUserId: string;
}): Promise<typeof userTable.$inferSelect | undefined> {
	const [requesterRow] = await params.db
		.select()
		.from(userTable)
		.where(eq(userTable.id, params.requesterUserId))
		.limit(1);
	return requesterRow;
}

async function countRequestIntroductions(params: {
	db: typeof defaultDb;
	requestId: string;
}): Promise<number> {
	const [introCount] = await params.db
		.select({
			count: sql<number>`count(*)`,
		})
		.from(introductionTable)
		.where(eq(introductionTable.requestId, params.requestId));

	return Number(introCount?.count ?? 0);
}

export function createIntroductionRequestRepositoryDrizzle(
	dependencies: IntroductionRequestRepositoryDrizzleDependencies = {},
): IntroductionRequestRepository {
	const db = dependencies.db ?? defaultDb;
	const logger =
		dependencies.logger ?? createLogger("introductions.requests.repository");

	return {
		async create(params) {
			try {
				const [row] = await db
					.insert(introductionRequestTable)
					.values({
						requesterUserId: params.requesterUserId,
						originalMessages: params.originalMessages.map((m) => ({
							...m,
						})),
						structuredCriteria: params.structuredCriteria,
						notes: params.notes ?? null,
					})
					.returning();

				if (!row) {
					throw createDatabaseError(
						"create introduction request",
						"missing row",
					);
				}

				return mapRequestRow(row, logger);
			} catch (error) {
				logger.error({
					event: "introductions.requests.create_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("create introduction request", error);
			}
		},
		async countOpenRequestsByRequester(params) {
			try {
				const [result] = await db
					.select({
						count: sql<number>`count(*)`,
					})
					.from(introductionRequestTable)
					.leftJoin(
						introductionTable,
						eq(introductionTable.requestId, introductionRequestTable.id),
					)
					.where(
						and(
							eq(
								introductionRequestTable.requesterUserId,
								params.requesterUserId,
							),
							isNull(introductionTable.id),
						),
					);

				return Number(result?.count ?? 0);
			} catch (error) {
				logger.error({
					event: "introductions.requests.count_open_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: { requesterUserId: params.requesterUserId },
				});
				throw createDatabaseError("count open introduction requests", error);
			}
		},
		async list(params) {
			try {
				const whereConditions = params.requesterUserId
					? eq(introductionRequestTable.requesterUserId, params.requesterUserId)
					: undefined;

				const baseQuery = db
					.select({
						request: introductionRequestTable,
						requesterName: userTable.name,
						introsMade: sql<number>`count(${introductionTable.id})`,
					})
					.from(introductionRequestTable)
					.innerJoin(
						userTable,
						eq(userTable.id, introductionRequestTable.requesterUserId),
					)
					.leftJoin(
						introductionTable,
						eq(introductionTable.requestId, introductionRequestTable.id),
					)
					.where(whereConditions)
					.groupBy(introductionRequestTable.id, userTable.name);

				const filtered = params.openOnly
					? baseQuery.having(sql`count(${introductionTable.id}) = 0`)
					: baseQuery;

				const rows = await filtered.orderBy(
					desc(introductionRequestTable.createdAt),
				);

				return rows.map((row) => {
					const mappedRequest = mapRequestRow(row.request, logger);
					return {
						id: mappedRequest.id,
						requesterUserId: mappedRequest.requesterUserId,
						requesterName: row.requesterName,
						requestSummary: summarizeRequest(mappedRequest.originalMessages),
						introsMade: Number(row.introsMade),
						createdAt: mappedRequest.createdAt,
					} satisfies IntroductionRequestListItem;
				});
			} catch (error) {
				logger.error({
					event: "introductions.requests.list_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
				});
				throw createDatabaseError("list introduction requests", error);
			}
		},
		async getDetail(params) {
			try {
				const requestRow = await findIntroductionRequestById({
					db,
					requestId: params.requestId,
				});
				if (!requestRow) {
					return null;
				}

				const request = mapRequestRow(requestRow, logger);
				const requesterRow = await findRequesterById({
					db,
					requesterUserId: request.requesterUserId,
				});
				if (!requesterRow) {
					return null;
				}

				const introsMade = await countRequestIntroductions({
					db,
					requestId: request.id,
				});

				return {
					request,
					requester: mapUserRow(requesterRow),
					introsMade,
				} satisfies IntroductionRequestDetail;
			} catch (error) {
				logger.error({
					event: "introductions.requests.get_detail_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: { requestId: params.requestId },
				});
				throw createDatabaseError("get introduction request detail", error);
			}
		},
	};
}
