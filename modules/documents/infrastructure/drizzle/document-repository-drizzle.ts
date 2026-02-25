import { asc, desc, eq } from "drizzle-orm";
import { asUserId, createDatabaseError } from "@/modules/kernel/domain";
import { withDatabaseErrorDetails } from "@/modules/kernel/infrastructure/db/db-error-details";
import { db as defaultDb } from "@/modules/kernel/infrastructure/db/index";
import { document as documentTable } from "@/modules/kernel/infrastructure/db/schema";
import { createLogger, type Logger } from "@/modules/kernel/observability";
import type { DocumentRepository } from "../../application/ports/document-repository";
import type { Document } from "../../domain";

export interface DocumentRepositoryDependencies {
	db?: typeof defaultDb;
	logger?: Logger;
}

function mapDocument(row: typeof documentTable.$inferSelect): Document {
	return {
		id: row.id,
		createdAt: row.createdAt,
		title: row.title,
		content: row.content ?? null,
		kind: row.kind === "sheet" ? "sheet" : "text",
		userId: asUserId(row.userId),
	};
}

export function createDocumentRepository(
	dependencies: DocumentRepositoryDependencies = {},
): DocumentRepository {
	const db = dependencies.db ?? defaultDb;
	const logger = dependencies.logger ?? createLogger("documents.repository");

	return {
		async getAllById(id: string): Promise<Document[]> {
			try {
				const rows = await db
					.select()
					.from(documentTable)
					.where(eq(documentTable.id, id))
					.orderBy(asc(documentTable.createdAt));
				return rows.map(mapDocument);
			} catch (error) {
				logger.error({
					event: "documents.repository.get_all_by_id_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ documentId: id }, error),
				});
				throw createDatabaseError("get documents by id", error, {
					documentId: id,
				});
			}
		},
		async getById(id: string): Promise<Document | undefined> {
			try {
				const [row] = await db
					.select()
					.from(documentTable)
					.where(eq(documentTable.id, id))
					.orderBy(desc(documentTable.createdAt));
				return row ? mapDocument(row) : undefined;
			} catch (error) {
				logger.error({
					event: "documents.repository.get_by_id_failed",
					error: error instanceof Error ? error.message : String(error),
					exception: error instanceof Error ? error : undefined,
					details: withDatabaseErrorDetails({ documentId: id }, error),
				});
				throw createDatabaseError("get document by id", error, {
					documentId: id,
				});
			}
		},
	};
}
