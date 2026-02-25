import type { Document } from "../../domain";

export interface DocumentRepository {
	getById: (id: string) => Promise<Document | undefined>;
	getAllById: (id: string) => Promise<Document[]>;
}
