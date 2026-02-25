import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createVoteRepository } from "@/modules/votes/infrastructure/drizzle/vote-repository-drizzle";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";
import {
	createChat,
	createMessage,
	createUser,
} from "@/tests/support/test-data-builders";

describe("vote repository (drizzle)", () => {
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

	it("creates and updates votes", async () => {
		const user = await createUser(db);
		const chatId = await createChat(db, user.id);
		const messageId = await createMessage(db, chatId);

		const repo = createVoteRepository({ db: db.db });

		await repo.recordVoteForChatUser({
			chatId,
			messageId,
			type: "up",
			userId: user.id,
		});
		await repo.recordVoteForChatUser({
			chatId,
			messageId,
			type: "down",
			userId: user.id,
		});

		const result = await repo.listVotesForChatUser({
			chatId,
			userId: user.id,
		});

		if (result.outcome !== "ok") {
			throw new Error("Expected ok outcome");
		}

		expect(result.votes).toHaveLength(1);
		expect(result.votes[0]?.messageId).toBe(messageId);
		expect(result.votes[0]?.isUpvoted).toBe(false);
	});
});
