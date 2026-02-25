import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createDocumentRepository } from "@/modules/documents/infrastructure/drizzle/document-repository-drizzle";
import * as schema from "@/modules/kernel/infrastructure/db/schema";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";
import { createUser } from "@/tests/support/test-data-builders";

describe("document repository (drizzle)", () => {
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

	it("returns documents by id", async () => {
		const user = await createUser(db);
		const documentId = crypto.randomUUID();
		const createdAt = new Date("2024-01-01T00:00:00.000Z");

		await db.db.insert(schema.document).values({
			id: documentId,
			createdAt,
			title: "Doc",
			content: "Content",
			kind: "sheet",
			userId: user.id,
		});

		const repo = createDocumentRepository({ db: db.db });
		const documents = await repo.getAllById(documentId);

		expect(documents).toHaveLength(1);
		expect(documents[0]?.title).toBe("Doc");
		expect(documents[0]?.kind).toBe("sheet");
	});

	it("returns latest document by id", async () => {
		const user = await createUser(db);
		const documentId = crypto.randomUUID();
		const createdAt = new Date("2024-01-01T00:00:00.000Z");

		await db.db.insert(schema.document).values({
			id: documentId,
			createdAt,
			title: "Doc",
			content: "Content",
			kind: "text",
			userId: user.id,
		});

		const repo = createDocumentRepository({ db: db.db });
		const latest = await repo.getById(documentId);

		expect(latest?.title).toBe("Doc");
		expect(latest?.content).toBe("Content");
	});
});
