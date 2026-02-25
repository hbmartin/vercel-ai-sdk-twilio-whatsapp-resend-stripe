import type {
	CreateIntroductionRequestParams,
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
import type { Logger } from "@/modules/kernel/observability";
import { findDemoUserById } from "./demo-user-document";
import {
	createStringIdFilter,
	type MongoCollection,
	type MongoDbPort,
	type MongoDocumentWithId,
} from "./mongo-db-port";

const DEMO_REQUESTS_COLLECTION = "demo_introduction_requests";
const DEMO_INTRODUCTIONS_COLLECTION = "demo_introductions";

interface DemoRequestDocument {
	requesterUserId: string;
	originalMessages: unknown[];
	structuredCriteria: Record<string, unknown>;
	notes: string | null;
	createdAt: string;
	updatedAt: string;
}

interface DemoIntroductionSummaryDocument {
	requestId: string;
}

interface DemoIntroductionRequestRepositoryContext {
	requestsCollection: MongoCollection<DemoRequestDocument>;
	introductionsCollection: MongoCollection<DemoIntroductionSummaryDocument>;
	db: MongoDbPort;
	logger: Logger;
}

export interface DemoIntroductionRequestRepositoryMongodbDependencies {
	db: MongoDbPort;
	logger: Logger;
}

function mapRequestDoc(
	id: string,
	doc: DemoRequestDocument,
	logger: Logger,
): IntroductionRequestRecord {
	const originalMessages = introductionOriginalMessagesSchema.safeParse(
		doc.originalMessages,
	);
	if (!originalMessages.success) {
		logger.warn({
			event: "demo.requests.parse_failed",
			details: { id, field: "originalMessages" },
		});
	}

	const structuredCriteria = introductionStructuredCriteriaSchema.safeParse(
		doc.structuredCriteria,
	);
	if (!structuredCriteria.success) {
		logger.warn({
			event: "demo.requests.parse_failed",
			details: { id, field: "structuredCriteria" },
		});
	}

	return {
		id: asIntroductionRequestId(id),
		requesterUserId: asUserId(doc.requesterUserId),
		originalMessages: originalMessages.success ? originalMessages.data : [],
		structuredCriteria: structuredCriteria.success
			? structuredCriteria.data
			: {},
		notes: doc.notes,
		createdAt: new Date(doc.createdAt),
		updatedAt: new Date(doc.updatedAt),
	};
}

function logRepositoryError(params: {
	logger: Logger;
	event: string;
	error: unknown;
	details?: Record<string, unknown>;
}): void {
	params.logger.error({
		event: params.event,
		error:
			params.error instanceof Error
				? params.error.message
				: String(params.error),
		exception: params.error instanceof Error ? params.error : undefined,
		details: params.details,
	});
}

function toRequestId(
	document: MongoDocumentWithId<DemoRequestDocument>,
): string {
	return document._id.toHexString();
}

interface IntroductionCountByRequestId {
	_id: string;
	count: number;
}

async function collectIntroductionsByRequestId(params: {
	introductionsCollection: DemoIntroductionRequestRepositoryContext["introductionsCollection"];
	requestIds: readonly string[];
}): Promise<Map<string, number>> {
	if (params.requestIds.length === 0) {
		return new Map();
	}

	const introductions = await params.introductionsCollection
		.aggregate<IntroductionCountByRequestId>([
			{
				$match: {
					requestId: { $in: [...params.requestIds] },
				},
			},
			{
				$group: {
					_id: "$requestId",
					count: { $sum: 1 },
				},
			},
		])
		.toArray();

	return new Map(
		introductions.map((introduction) => [introduction._id, introduction.count]),
	);
}

async function collectRequesterNames(params: {
	context: DemoIntroductionRequestRepositoryContext;
	requesterIds: readonly string[];
}): Promise<Map<string, string>> {
	const uniqueRequesterIds = [...new Set(params.requesterIds)];
	const nameEntries = await Promise.all(
		uniqueRequesterIds.map(async (requesterId) => {
			const requester = await findDemoUserById({
				db: params.context.db,
				userId: requesterId,
			});
			return [requesterId, requester?.name ?? "Unknown demo user"] as const;
		}),
	);
	return new Map(nameEntries);
}

function createCreateMethod(
	context: DemoIntroductionRequestRepositoryContext,
): IntroductionRequestRepository["create"] {
	return async (params: CreateIntroductionRequestParams) => {
		const now = new Date().toISOString();
		const doc: DemoRequestDocument = {
			requesterUserId: params.requesterUserId,
			originalMessages: params.originalMessages.map((message) => ({
				...message,
			})),
			structuredCriteria: params.structuredCriteria,
			notes: params.notes ?? null,
			createdAt: now,
			updatedAt: now,
		};

		try {
			const result = await context.requestsCollection.insertOne(doc);
			const id = result.insertedId.toHexString();
			context.logger.info({
				event: "demo.requests.created",
				details: { id, requesterUserId: params.requesterUserId },
			});
			return mapRequestDoc(id, doc, context.logger);
		} catch (error) {
			logRepositoryError({
				logger: context.logger,
				event: "demo.requests.create_failed",
				error,
				details: { requesterUserId: params.requesterUserId },
			});
			throw createDatabaseError("create demo introduction request", error);
		}
	};
}

function createCountOpenRequestsMethod(
	context: DemoIntroductionRequestRepositoryContext,
): IntroductionRequestRepository["countOpenRequestsByRequester"] {
	return async (params) => {
		try {
			const requestDocuments = await context.requestsCollection
				.find({ requesterUserId: params.requesterUserId })
				.toArray();
			const requestIds = requestDocuments.map(toRequestId);
			const introCountsByRequestId = await collectIntroductionsByRequestId({
				introductionsCollection: context.introductionsCollection,
				requestIds,
			});
			return requestIds.filter((requestId) => {
				return (introCountsByRequestId.get(requestId) ?? 0) === 0;
			}).length;
		} catch (error) {
			logRepositoryError({
				logger: context.logger,
				event: "demo.requests.count_open_failed",
				error,
				details: { requesterUserId: params.requesterUserId },
			});
			throw createDatabaseError(
				"count open demo introduction requests by requester",
				error,
			);
		}
	};
}

function createListMethod(
	context: DemoIntroductionRequestRepositoryContext,
): IntroductionRequestRepository["list"] {
	return async (params) => {
		const filter: Record<string, unknown> = {};
		if (params.requesterUserId) {
			filter["requesterUserId"] = params.requesterUserId;
		}

		try {
			const documents = await context.requestsCollection
				.find(filter)
				.sort({ createdAt: -1 })
				.toArray();
			const requestIds = documents.map(toRequestId);
			const introCountsByRequestId = await collectIntroductionsByRequestId({
				introductionsCollection: context.introductionsCollection,
				requestIds,
			});
			const requesterNamesById = await collectRequesterNames({
				context,
				requesterIds: documents.map((document) => document.requesterUserId),
			});

			return documents.flatMap((document): IntroductionRequestListItem[] => {
				const requestId = toRequestId(document);
				const introsMade = introCountsByRequestId.get(requestId) ?? 0;
				if (params.openOnly && introsMade > 0) {
					return [];
				}
				const requestRecord = mapRequestDoc(
					requestId,
					document,
					context.logger,
				);
				return [
					{
						id: requestRecord.id,
						requesterUserId: requestRecord.requesterUserId,
						requesterName:
							requesterNamesById.get(document.requesterUserId) ??
							"Unknown demo user",
						requestSummary: summarizeRequest(requestRecord.originalMessages),
						introsMade,
						createdAt: requestRecord.createdAt,
					},
				];
			});
		} catch (error) {
			logRepositoryError({
				logger: context.logger,
				event: "demo.requests.list_failed",
				error,
				details: {
					requesterUserId: params.requesterUserId,
					openOnly: params.openOnly,
				},
			});
			throw createDatabaseError("list demo introduction requests", error);
		}
	};
}

function createGetDetailMethod(
	context: DemoIntroductionRequestRepositoryContext,
): IntroductionRequestRepository["getDetail"] {
	return async (params) => {
		const idFilter = createStringIdFilter(params.requestId);
		if (!idFilter) {
			context.logger.warn({
				event: "demo.requests.invalid_id_for_get_detail",
				details: { requestId: params.requestId },
			});
			return null;
		}

		try {
			const document = await context.requestsCollection.findOne(idFilter);
			if (!document) {
				return null;
			}

			const requestId = toRequestId(document);
			const requestRecord = mapRequestDoc(requestId, document, context.logger);
			const requester = await findDemoUserById({
				db: context.db,
				userId: document.requesterUserId,
			});
			if (!requester) {
				return null;
			}

			const introsMade =
				(
					await collectIntroductionsByRequestId({
						introductionsCollection: context.introductionsCollection,
						requestIds: [requestId],
					})
				).get(requestId) ?? 0;

			return {
				request: requestRecord,
				requester,
				introsMade,
			} satisfies IntroductionRequestDetail;
		} catch (error) {
			logRepositoryError({
				logger: context.logger,
				event: "demo.requests.get_detail_failed",
				error,
				details: { requestId: params.requestId },
			});
			throw createDatabaseError("get demo introduction request detail", error);
		}
	};
}

export function createDemoIntroductionRequestRepositoryMongodb(
	deps: DemoIntroductionRequestRepositoryMongodbDependencies,
): IntroductionRequestRepository {
	const context: DemoIntroductionRequestRepositoryContext = {
		requestsCollection: deps.db.collection<DemoRequestDocument>(
			DEMO_REQUESTS_COLLECTION,
		),
		introductionsCollection:
			deps.db.collection<DemoIntroductionSummaryDocument>(
				DEMO_INTRODUCTIONS_COLLECTION,
			),
		db: deps.db,
		logger: deps.logger,
	};

	return {
		create: createCreateMethod(context),
		countOpenRequestsByRequester: createCountOpenRequestsMethod(context),
		list: createListMethod(context),
		getDetail: createGetDetailMethod(context),
	};
}
