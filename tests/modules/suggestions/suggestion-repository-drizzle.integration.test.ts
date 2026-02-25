import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/modules/kernel/infrastructure/db/schema";
import { createSuggestionRepository } from "@/modules/suggestions/infrastructure/drizzle/suggestion-repository-drizzle";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";
import { createUser } from "@/tests/support/test-data-builders";

describe("suggestion repository (drizzle)", () => {
	const testDb = createPgliteTestDatabase();
	let db: Awaited<typeof testDb>;

	beforeAll(async () => {
		db = await testDb;
	});

	beforeEach(async () => {
		await db.truncate();
	});

	afterAll(async () => {
		await db.close();
	});

	it("saves and fetches suggestions by document", async () => {
		const user = await createUser(db);
		const documentId = crypto.randomUUID();
		await db.db.insert(schema.document).values({
			id: documentId,
			createdAt: new Date(),
			title: "Doc",
			content: "Content",
			kind: "text",
			userId: user.id,
		});

		const repo = createSuggestionRepository({ db: db.db });
		const suggestionId = crypto.randomUUID();

		await repo.save({
			suggestions: [
				{
					id: suggestionId,
					documentId,
					originalText: "original",
					suggestedText: "suggested",
					description: null,
					isResolved: false,
					userId: user.id,
					createdAt: new Date(),
				},
			],
		});

		const suggestions = await repo.getByDocumentId(documentId);

		expect(suggestions).toHaveLength(1);
		expect(suggestions[0]?.id).toBe(suggestionId);
		expect(suggestions[0]?.description).toBeNull();
	});
});
