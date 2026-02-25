import type {
	IntroducedCandidate,
	IntroductionRecord,
	IntroductionRepository,
	ReserveIntroductionParams,
	ReserveIntroductionResult,
} from "@/modules/introductions/application/ports/introduction-repository";
import {
	asIntroductionId,
	asIntroductionRequestId,
} from "@/modules/introductions/domain";
import { asUserId, createDatabaseError } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import {
	createStringIdFilter,
	type MongoCollection,
	type MongoDbPort,
} from "./mongo-db-port";

const DEMO_INTRODUCTIONS_COLLECTION = "demo_introductions";

interface DemoIntroductionDocument {
	requestId: string;
	createdByAdminId: string | null;
	user1Id: string;
	user2Id: string;
	pairKey?: string;
	aiIntro: string;
	editedIntro: string;
	user1EmailId: string | null;
	user2EmailId: string | null;
	promptVersion: number;
	createdAt: string;
}

interface IntroductionPairFilter extends Record<string, unknown> {
	$or: [
		{ pairKey: string },
		{ user1Id: string; user2Id: string },
		{ user1Id: string; user2Id: string },
	];
}

interface IntroductionRepositoryContext {
	collection: MongoCollection<DemoIntroductionDocument>;
	logger: Logger;
}

export interface DemoIntroductionRepositoryMongodbDependencies {
	db: MongoDbPort;
	logger: Logger;
}

function toPairKey(user1Id: string, user2Id: string): string {
	return [user1Id, user2Id].sort().join("::");
}

function createPairFilter(
	user1Id: string,
	user2Id: string,
): IntroductionPairFilter {
	const pairKey = toPairKey(user1Id, user2Id);
	return {
		$or: [
			{ pairKey },
			{ user1Id, user2Id },
			{ user1Id: user2Id, user2Id: user1Id },
		],
	};
}

function mapIntroDoc(
	id: string,
	doc: DemoIntroductionDocument,
): IntroductionRecord {
	return {
		id: asIntroductionId(id),
		requestId: asIntroductionRequestId(doc.requestId),
		createdByAdminId: doc.createdByAdminId
			? asUserId(doc.createdByAdminId)
			: undefined,
		user1Id: asUserId(doc.user1Id),
		user2Id: asUserId(doc.user2Id),
		aiIntro: doc.aiIntro,
		editedIntro: doc.editedIntro,
		user1EmailId: doc.user1EmailId,
		user2EmailId: doc.user2EmailId,
		createdAt: new Date(doc.createdAt),
		promptVersion: doc.promptVersion,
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

function createReserveMethod(
	context: IntroductionRepositoryContext,
): IntroductionRepository["reserve"] {
	return async (
		params: ReserveIntroductionParams,
	): Promise<ReserveIntroductionResult> => {
		try {
			const existing = await context.collection.findOne(
				createPairFilter(params.user1Id, params.user2Id),
			);

			if (existing) {
				return {
					outcome: "conflict",
					introducedAt: new Date(existing.createdAt),
				};
			}

			const now = new Date().toISOString();
			const doc: DemoIntroductionDocument = {
				requestId: params.requestId,
				createdByAdminId: params.createdByAdminId,
				user1Id: params.user1Id,
				user2Id: params.user2Id,
				pairKey: toPairKey(params.user1Id, params.user2Id),
				aiIntro: params.aiIntro,
				editedIntro: params.editedIntro,
				user1EmailId: null,
				user2EmailId: null,
				promptVersion: params.promptVersion,
				createdAt: now,
			};

			const result = await context.collection.insertOne(doc);
			const id = result.insertedId.toHexString();

			context.logger.info({
				event: "demo.introductions.reserved",
				details: {
					id,
					user1Id: params.user1Id,
					user2Id: params.user2Id,
				},
			});

			return {
				outcome: "created",
				introduction: mapIntroDoc(id, doc),
			};
		} catch (error) {
			logRepositoryError({
				logger: context.logger,
				event: "demo.introductions.reserve_failed",
				error,
				details: {
					user1Id: params.user1Id,
					user2Id: params.user2Id,
				},
			});
			throw createDatabaseError("reserve demo introduction pair", error);
		}
	};
}

function createGetByPairMethod(
	context: IntroductionRepositoryContext,
): IntroductionRepository["getByPair"] {
	return async (params) => {
		try {
			const doc = await context.collection.findOne(
				createPairFilter(params.user1Id, params.user2Id),
			);
			if (!doc) {
				return null;
			}
			return mapIntroDoc(doc._id.toHexString(), doc);
		} catch (error) {
			logRepositoryError({
				logger: context.logger,
				event: "demo.introductions.get_by_pair_failed",
				error,
				details: {
					user1Id: params.user1Id,
					user2Id: params.user2Id,
				},
			});
			throw createDatabaseError("get demo introduction pair", error);
		}
	};
}

function createUpdateEmailIdsMethod(
	context: IntroductionRepositoryContext,
): IntroductionRepository["updateEmailIds"] {
	return async (params) => {
		const updates: Record<string, string> = {
			...(params.user1EmailId !== undefined
				? { user1EmailId: params.user1EmailId }
				: {}),
			...(params.user2EmailId !== undefined
				? { user2EmailId: params.user2EmailId }
				: {}),
		};

		if (Object.keys(updates).length === 0) {
			return;
		}

		const idFilter = createStringIdFilter(params.introductionId);
		if (!idFilter) {
			context.logger.warn({
				event: "demo.introductions.invalid_id_for_update_email_ids",
				details: { introductionId: params.introductionId },
			});
			return;
		}

		try {
			await context.collection.updateOne(idFilter, { $set: updates });
		} catch (error) {
			logRepositoryError({
				logger: context.logger,
				event: "demo.introductions.update_email_ids_failed",
				error,
				details: { introductionId: params.introductionId },
			});
			throw createDatabaseError("update demo introduction email IDs", error);
		}
	};
}

function createUpdateIntroTextMethod(
	context: IntroductionRepositoryContext,
): IntroductionRepository["updateIntroText"] {
	return async (params) => {
		const idFilter = createStringIdFilter(params.introductionId);
		if (!idFilter) {
			context.logger.warn({
				event: "demo.introductions.invalid_id_for_update_intro_text",
				details: { introductionId: params.introductionId },
			});
			return;
		}

		try {
			await context.collection.updateOne(idFilter, {
				$set: {
					aiIntro: params.aiIntro,
					editedIntro: params.editedIntro,
				},
			});
		} catch (error) {
			logRepositoryError({
				logger: context.logger,
				event: "demo.introductions.update_intro_text_failed",
				error,
				details: { introductionId: params.introductionId },
			});
			throw createDatabaseError("update demo introduction text", error);
		}
	};
}

function createListIntroducedCandidatesMethod(
	context: IntroductionRepositoryContext,
): IntroductionRepository["listIntroducedCandidatesForRequester"] {
	return async (params) => {
		const requesterUserId = params.requesterUserId;
		const filter: Record<string, unknown> = {
			$or: [{ user1Id: requesterUserId }, { user2Id: requesterUserId }],
		};

		if (params.candidateUserIds && params.candidateUserIds.length > 0) {
			filter["$or"] = [
				{
					user1Id: requesterUserId,
					user2Id: { $in: params.candidateUserIds },
				},
				{
					user2Id: requesterUserId,
					user1Id: { $in: params.candidateUserIds },
				},
			];
		}

		try {
			const docs = await context.collection.find(filter).toArray();
			return docs.map((doc): IntroducedCandidate => {
				const docUser1Id = asUserId(doc.user1Id);
				const docUser2Id = asUserId(doc.user2Id);
				return {
					candidateUserId:
						docUser1Id === requesterUserId ? docUser2Id : docUser1Id,
					introducedAt: new Date(doc.createdAt),
				};
			});
		} catch (error) {
			logRepositoryError({
				logger: context.logger,
				event: "demo.introductions.list_introduced_candidates_failed",
				error,
				details: { requesterUserId: params.requesterUserId },
			});
			throw createDatabaseError(
				"list introduced demo candidates for requester",
				error,
			);
		}
	};
}

export function createDemoIntroductionRepositoryMongodb(
	deps: DemoIntroductionRepositoryMongodbDependencies,
): IntroductionRepository {
	const context: IntroductionRepositoryContext = {
		collection: deps.db.collection<DemoIntroductionDocument>(
			DEMO_INTRODUCTIONS_COLLECTION,
		),
		logger: deps.logger,
	};

	return {
		reserve: createReserveMethod(context),
		getByPair: createGetByPairMethod(context),
		updateEmailIds: createUpdateEmailIdsMethod(context),
		updateIntroText: createUpdateIntroTextMethod(context),
		listIntroducedCandidatesForRequester:
			createListIntroducedCandidatesMethod(context),
	};
}
