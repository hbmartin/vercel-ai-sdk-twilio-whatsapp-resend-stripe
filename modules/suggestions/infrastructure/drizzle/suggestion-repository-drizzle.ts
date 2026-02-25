import { eq } from "drizzle-orm";
import { asUserId, createDatabaseError } from "@/modules/kernel/domain";
import { withDatabaseErrorDetails } from "@/modules/kernel/infrastructure/db/db-error-details";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db/index";
import { suggestion as suggestionTable } from "@/modules/kernel/infrastructure/db/schema";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type {
	SaveSuggestionsParams,
	SuggestionRepository,
} from "../../application/ports/suggestion-repository";
import type { Suggestion } from "../../domain";

export interface SuggestionRepositoryDependencies {
	db?: typeof defaultDb;
	logger?: Logger;
}

function mapSuggestion(row: typeof suggestionTable.$inferSelect): Suggestion {
	return {
		id: row.id,
		documentId: row.documentId,
		originalText: row.originalText,
		suggestedText: row.suggestedText,
		description: row.description ?? null,
		isResolved: row.isResolved,
		userId: asUserId(row.userId),
		createdAt: row.createdAt,
	};
}

export function createSuggestionRepository(
	dependencies: SuggestionRepositoryDependencies = {},
): SuggestionRepository {
	const db = dependencies.db ?? defaultDb;
	const logger = dependencies.logger ?? createLogger("suggestions.repository");

	return {
		async save(params: SaveSuggestionsParams): Promise<unknown> {
			try {
				return await db.insert(suggestionTable).values(
					params.suggestions.map((suggestion) => ({
						id: suggestion.id,
						documentId: suggestion.documentId,
						originalText: suggestion.originalText,
						suggestedText: suggestion.suggestedText,
						description: suggestion.description,
						isResolved: suggestion.isResolved,
						userId: suggestion.userId,
						createdAt: suggestion.createdAt,
					})),
				);
			} catch (error) {
				logger.error({
					event: "suggestions.repository.save_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails(
						{ suggestionCount: params.suggestions.length },
						error,
					),
				});
				throw createDatabaseError("save suggestions", error, {
					suggestionCount: params.suggestions.length,
				});
			}
		},
		async getByDocumentId(documentId: string): Promise<Suggestion[]> {
			try {
				const rows = await db
					.select()
					.from(suggestionTable)
					.where(eq(suggestionTable.documentId, documentId));
				return rows.map(mapSuggestion);
			} catch (error) {
				logger.error({
					event: "suggestions.repository.get_by_document_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ documentId }, error),
				});
				throw createDatabaseError("get suggestions by document id", error, {
					documentId,
				});
			}
		},
	};
}
