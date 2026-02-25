import { and, eq, ilike, inArray, ne } from "drizzle-orm";
import type { IntroductionCandidateRepository } from "@/modules/introductions/application/ports/introduction-candidate-repository";
import { createDatabaseError } from "@/modules/kernel/domain";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db";
import { user as userTable } from "@/modules/kernel/infrastructure/db/schema";
import { escapeLikePattern } from "@/modules/kernel/infrastructure/db/sql/escape-like-pattern";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import { mapUserRow } from "./map-user-row";

export interface IntroductionCandidateRepositoryDrizzleDependencies {
	db?: typeof defaultDb;
	logger?: Logger;
}

export function createIntroductionCandidateRepositoryDrizzle(
	dependencies: IntroductionCandidateRepositoryDrizzleDependencies = {},
): IntroductionCandidateRepository {
	const db = dependencies.db ?? defaultDb;
	const logger =
		dependencies.logger ?? createLogger("introductions.candidates.repository");

	return {
		async searchInternalByName(params) {
			try {
				const query = params.query.trim();
				if (!query) {
					return [];
				}
				const rows = await db
					.select()
					.from(userTable)
					.where(
						and(
							ilike(userTable.name, `%${escapeLikePattern(query)}%`),
							ne(userTable.id, params.excludeUserId),
						),
					)
					.limit(params.limit);

				return rows.map(mapUserRow);
			} catch (error) {
				logger.error({
					event: "introductions.candidates.search_internal_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: { query: params.query },
				});
				throw createDatabaseError(
					"search internal introduction candidates",
					error,
				);
			}
		},
		async listByEmails(params) {
			try {
				if (params.emails.length === 0) {
					return [];
				}
				const rows = await db
					.select()
					.from(userTable)
					.where(inArray(userTable.email, params.emails));
				return rows.map(mapUserRow);
			} catch (error) {
				logger.error({
					event: "introductions.candidates.list_by_emails_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: { emailCount: params.emails.length },
				});
				throw createDatabaseError(
					"list introduction candidates by email",
					error,
				);
			}
		},
		async getById(params) {
			try {
				const [row] = await db
					.select()
					.from(userTable)
					.where(eq(userTable.id, params.userId))
					.limit(1);
				return row ? mapUserRow(row) : null;
			} catch (error) {
				logger.error({
					event: "introductions.candidates.get_by_id_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: { userId: params.userId },
				});
				throw createDatabaseError("get introduction candidate by id", error);
			}
		},
	};
}
