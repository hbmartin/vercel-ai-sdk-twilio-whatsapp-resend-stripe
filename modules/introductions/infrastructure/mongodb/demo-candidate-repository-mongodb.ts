import type { IntroductionCandidateRepository } from "@/modules/introductions/application/ports/introduction-candidate-repository";
import { createDatabaseError } from "@/modules/kernel/domain";
import type { Logger } from "@/modules/kernel/observability";
import {
	findDemoUserById,
	getDemoUsersCollection,
	mapDemoUserDoc,
} from "./demo-user-document";
import { escapeRegexPattern } from "./escape-regex-pattern";
import type { MongoDbPort } from "./mongo-db-port";

export interface DemoCandidateRepositoryMongodbDependencies {
	db: MongoDbPort;
	logger: Logger;
}

export function createDemoCandidateRepositoryMongodb(
	deps: DemoCandidateRepositoryMongodbDependencies,
): IntroductionCandidateRepository {
	const collection = getDemoUsersCollection(deps.db);

	return {
		async searchInternalByName(params) {
			const query = params.query.trim();
			if (!query) {
				return [];
			}
			const escapedQuery = escapeRegexPattern(query);

			try {
				const docs = await collection
					.find({
						name: { $regex: escapedQuery, $options: "i" },
						userId: { $ne: params.excludeUserId },
					})
					.limit(params.limit)
					.toArray();

				return docs.map(mapDemoUserDoc);
			} catch (error) {
				deps.logger.error({
					event: "demo.candidates.search_internal_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: { query: params.query },
				});
				throw createDatabaseError(
					"search demo internal introduction candidates",
					error,
				);
			}
		},

		async listByEmails(params) {
			if (params.emails.length === 0) {
				return [];
			}

			try {
				const docs = await collection
					.find({ email: { $in: [...params.emails] } })
					.toArray();

				return docs.map(mapDemoUserDoc);
			} catch (error) {
				deps.logger.error({
					event: "demo.candidates.list_by_emails_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: { emailCount: params.emails.length },
				});
				throw createDatabaseError(
					"list demo introduction candidates by email",
					error,
				);
			}
		},

		async getById(params) {
			try {
				return await findDemoUserById({
					db: deps.db,
					userId: params.userId,
				});
			} catch (error) {
				deps.logger.error({
					event: "demo.candidates.get_by_id_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: { userId: params.userId },
				});
				throw createDatabaseError(
					"get demo introduction candidate by id",
					error,
				);
			}
		},
	};
}
