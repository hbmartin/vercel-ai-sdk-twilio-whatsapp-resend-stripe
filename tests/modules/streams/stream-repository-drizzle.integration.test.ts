import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createStreamRepository } from "@/modules/streams/infrastructure/drizzle/stream-repository-drizzle";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";
import { createChat, createUser } from "@/tests/support/test-data-builders";

describe("stream repository (drizzle)", () => {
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

	it("creates and lists stream ids by chat", async () => {
		const user = await createUser(db);
		const chatId = await createChat(db, user.id);
		const repo = createStreamRepository({ db: db.db });

		const firstStreamId = crypto.randomUUID();
		const secondStreamId = crypto.randomUUID();

		await repo.create({ streamId: firstStreamId, chatId });
		await repo.create({ streamId: secondStreamId, chatId });

		const streamIds = await repo.getIdsByChatId(chatId);

		expect(streamIds).toHaveLength(2);
		expect(streamIds).toContain(firstStreamId);
		expect(streamIds).toContain(secondStreamId);
	});
});
