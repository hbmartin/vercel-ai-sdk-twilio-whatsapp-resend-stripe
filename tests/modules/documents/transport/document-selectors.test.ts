import { describe, expect, it } from "vitest";
import type { Document } from "@/modules/documents/domain";
import { getDocumentTimestampByIndex } from "@/modules/documents/transport/document-selectors";
import { asUserId } from "@/modules/kernel/domain";

describe("modules/documents/transport/document-selectors", () => {
	describe("getDocumentTimestampByIndex", () => {
		it("returns document timestamp at index", () => {
			const timestamp = new Date("2024-01-15");
			const documents: Document[] = [
				{
					id: "1",
					title: "Doc 1",
					kind: "text",
					content: "content",
					userId: asUserId("user1"),
					createdAt: timestamp,
				},
			];
			const result = getDocumentTimestampByIndex(documents, 0);
			expect(result).toEqual(timestamp);
		});

		it("returns current date when documents is empty", () => {
			const before = new Date();
			const result = getDocumentTimestampByIndex([], 0);
			const after = new Date();
			expect(result.getTime()).toBeGreaterThanOrEqual(before.getTime());
			expect(result.getTime()).toBeLessThanOrEqual(after.getTime());
		});

		it("returns current date when index is out of bounds", () => {
			const documents: Document[] = [
				{
					id: "1",
					title: "Doc 1",
					kind: "text",
					content: "content",
					userId: asUserId("user1"),
					createdAt: new Date("2024-01-15"),
				},
			];
			const before = new Date();
			const result = getDocumentTimestampByIndex(documents, 5);
			const after = new Date();
			expect(result.getTime()).toBeGreaterThanOrEqual(before.getTime());
			expect(result.getTime()).toBeLessThanOrEqual(after.getTime());
		});
	});
});
