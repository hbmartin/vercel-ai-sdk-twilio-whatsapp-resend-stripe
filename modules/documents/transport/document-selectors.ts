import type { Document } from "@/modules/documents/domain";

export function getDocumentTimestampByIndex(
	documents: Document[],
	index: number,
) {
	if (!documents) {
		return new Date();
	}
	const doc = documents[index];
	if (!doc) {
		return new Date();
	}

	return doc.createdAt;
}
