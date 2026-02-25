import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MESSAGE_SOURCE_VALUES } from "@/modules/messages/domain";
import { createMessageRepository } from "@/modules/messages/infrastructure/drizzle/message-repository-drizzle";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";
import { createChat, createUser } from "@/tests/support/test-data-builders";

describe("createMessageRepository", () => {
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

	it("normalizes non-array parts from persisted data", async () => {
		const user = await createUser(db);
		const chatId = await createChat(db, user.id);
		const messageId = crypto.randomUUID();

		await db.client.exec(`
			INSERT INTO "Message" ("id", "chatId", "role", "parts", "attachments", "metadata", "createdAt", "source")
			VALUES ('${messageId}', '${chatId}', 'assistant', '"not-an-array"'::jsonb, '[]'::jsonb, NULL, '2024-01-01T00:00:00.000Z', 2)
		`);

		const repo = createMessageRepository({ db: db.db });
		const result = await repo.getByChatId({ chatId });
		expect(result[0]?.parts).toEqual([]);
	});

	it("updates metadata, attachments and parts", async () => {
		const user = await createUser(db);
		const chatId = await createChat(db, user.id);
		const messageId = crypto.randomUUID();
		const repo = createMessageRepository({ db: db.db });

		await repo.save({
			messages: [
				{
					id: messageId,
					chatId,
					role: "assistant",
					source: MESSAGE_SOURCE_VALUES.ai,
					parts: [],
					attachments: [],
					metadata: null,
					createdAt: new Date("2024-01-01T00:00:00.000Z"),
				},
			],
		});

		await repo.updateMetadata({
			id: messageId,
			metadata: { provider: "twilio" },
		});
		await repo.updateAttachments({
			id: messageId,
			attachments: [
				{
					name: "one.txt",
					url: "https://example.com/one.txt",
					contentType: "text/plain",
				},
			],
		});
		await repo.appendParts({
			id: messageId,
			parts: [{ type: "text", text: "hello" }],
		});

		const updated = await repo.getById(messageId);
		expect(updated?.metadata).toEqual({ provider: "twilio" });
		expect(updated?.attachments).toHaveLength(1);
		expect(updated?.parts).toHaveLength(1);
	});

	it("returns null for unknown message id", async () => {
		const repo = createMessageRepository({ db: db.db });
		const message = await repo.getById(crypto.randomUUID());

		expect(message).toBeNull();
	});

	it("returns empty chat messages and zero count for chat not owned by user", async () => {
		const user = await createUser(db);
		const anotherUser = await createUser(db);
		const chatId = await createChat(db, user.id);
		const repo = createMessageRepository({ db: db.db });

		const result = await repo.getUserMessageCountWithChatMessages({
			userId: anotherUser.id,
			chatId,
			differenceInHours: 24,
		});

		expect(result.messageCount).toBe(0);
		expect(result.messages).toEqual([]);
	});
});
