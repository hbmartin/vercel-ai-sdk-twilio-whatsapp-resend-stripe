import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createChatRepository } from "@/modules/chats/infrastructure/drizzle/chat-repository-drizzle";
import { asChatId, asMessageSid } from "@/modules/kernel/domain";
import * as schema from "@/modules/kernel/infrastructure/db/schema";
import { MESSAGE_SOURCE_VALUES } from "@/modules/messages/domain";
import { createMessageRepository } from "@/modules/messages/infrastructure/drizzle/message-repository-drizzle";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";
import { createChat, createUser } from "@/tests/support/test-data-builders";

describe("chat repository (drizzle)", () => {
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

	it("saves and fetches chats", async () => {
		const user = await createUser(db);
		const repo = createChatRepository({ db: db.db });
		const chatId = asChatId(crypto.randomUUID());
		const createdAt = new Date("2024-01-15T10:30:00.000Z");
		const messageSid = asMessageSid("SM00000000000000000000000000000123");

		const saved = await repo.save({
			id: chatId,
			userId: user.id,
			title: "Test chat",
			messageSid,
			createdAt,
		});

		expect(saved.id).toBe(chatId);
		expect(saved.title).toBe("Test chat");
		expect(saved.userId).toBe(user.id);
		expect(saved.createdAt).toEqual(createdAt);
		expect(saved.messageSid).toBe(messageSid);

		const fetched = await repo.getById(chatId);
		expect(fetched?.id).toBe(chatId);
		expect(fetched?.title).toBe("Test chat");
		expect(fetched?.userId).toBe(user.id);
		expect(fetched?.createdAt).toEqual(createdAt);
		expect(fetched?.messageSid).toBe(messageSid);
	});

	it("deletes chats by id and by user", async () => {
		const user = await createUser(db);
		const repo = createChatRepository({ db: db.db });
		const chatId = asChatId(crypto.randomUUID());

		await repo.save({
			id: chatId,
			userId: user.id,
			title: "To delete",
			messageSid: null,
			createdAt: new Date(),
		});
		const deleted = await repo.deleteById(chatId);
		expect(deleted?.id).toBe(chatId);

		const anotherUser = await createUser(db);
		const otherChatId = asChatId(crypto.randomUUID());
		await repo.save({
			id: otherChatId,
			userId: anotherUser.id,
			title: "Another",
			messageSid: null,
			createdAt: new Date(),
		});
		const deleteAll = await repo.deleteAllByUserId(anotherUser.id);
		expect(deleteAll.deletedCount).toBe(1);
	});

	it("fetches latest chat for user", async () => {
		const user = await createUser(db);
		const repo = createChatRepository({ db: db.db });

		const chatId = asChatId(crypto.randomUUID());
		await repo.save({
			id: chatId,
			createdAt: new Date(),
			userId: user.id,
			title: "Only chat",
			messageSid: null,
		});

		const latest = await repo.getLatestForUser(user.id);
		expect(latest?.id).toBe(chatId);
	});

	it("returns latest chat with messages", async () => {
		const user = await createUser(db);
		const repo = createChatRepository({ db: db.db });
		const messageRepo = createMessageRepository({ db: db.db });

		const chatId = asChatId(crypto.randomUUID());
		await repo.save({
			id: chatId,
			createdAt: new Date("2024-01-01T12:00:00.000Z"),
			userId: user.id,
			title: "Latest",
			messageSid: null,
		});

		const messageId = crypto.randomUUID();
		await messageRepo.save({
			messages: [
				{
					id: messageId,
					chatId,
					role: "assistant",
					source: MESSAGE_SOURCE_VALUES.ai,
					parts: [{ type: "text", text: "Latest message" }],
					attachments: [],
					metadata: null,
					createdAt: new Date("2024-01-01T12:05:00.000Z"),
				},
			],
		});

		const result = await repo.getLatestChatWithMessages(user.id);

		expect(result?.chat.id).toBe(chatId);
		expect(result?.messages.map((message) => message.id)).toEqual([messageId]);
	});

	it("returns chat with messages filtered by since", async () => {
		const user = await createUser(db);
		const repo = createChatRepository({ db: db.db });
		const messageRepo = createMessageRepository({ db: db.db });
		const chatId = await createChat(db, user.id);
		const earlyMessageId = crypto.randomUUID();
		const lateMessageId = crypto.randomUUID();

		await messageRepo.save({
			messages: [
				{
					id: earlyMessageId,
					chatId,
					role: "user",
					source: MESSAGE_SOURCE_VALUES.whatsapp,
					parts: [{ type: "text", text: "Early" }],
					attachments: [],
					metadata: null,
					createdAt: new Date("2024-01-01T10:00:00.000Z"),
				},
				{
					id: lateMessageId,
					chatId,
					role: "assistant",
					source: MESSAGE_SOURCE_VALUES.ai,
					parts: [{ type: "text", text: "Late" }],
					attachments: [],
					metadata: null,
					createdAt: new Date("2024-01-01T12:00:00.000Z"),
				},
			],
		});

		const result = await repo.getByIdWithMessages({
			chatId,
			since: new Date("2024-01-01T11:00:00.000Z"),
		});

		expect(result?.chat.id).toBe(chatId);
		expect(result?.messages.map((message) => message.id)).toEqual([
			lateMessageId,
		]);
	});

	it("returns user chats with pagination (one per user)", async () => {
		const repo = createChatRepository({ db: db.db });
		const user = await createUser(db);

		const chatId = asChatId(crypto.randomUUID());
		await db.db.insert(schema.chat).values({
			id: chatId,
			createdAt: new Date(),
			userId: user.id,
			title: "Only chat",
		});

		const page = await repo.getByUserId({
			userId: user.id,
			limit: 10,
			startingAfter: null,
			endingBefore: null,
		});

		expect(page.chats).toHaveLength(1);
		expect(page.chats[0]?.id).toBe(chatId);
		expect(page.hasMore).toBe(false);
	});

	it("throws when pagination cursor is missing", async () => {
		const user = await createUser(db);
		const repo = createChatRepository({ db: db.db });

		await expect(
			repo.getByUserId({
				userId: user.id,
				limit: 5,
				startingAfter: asChatId(crypto.randomUUID()),
				endingBefore: null,
			}),
		).rejects.toMatchObject({
			name: "ChatCursorNotFoundError",
		});
	});

	it("returns null when chat lookups do not find a row", async () => {
		const user = await createUser(db);
		const repo = createChatRepository({ db: db.db });

		const missingChat = await repo.getById(asChatId(crypto.randomUUID()));
		expect(missingChat).toBeNull();

		const noMessagesResult = await repo.getByIdWithMessages({
			chatId: asChatId(crypto.randomUUID()),
			since: undefined,
		});
		expect(noMessagesResult).toBeNull();

		const noLatestChat = await repo.getLatestChatWithMessages(user.id);
		expect(noLatestChat).toBeNull();
	});

	describe("saveOrGetExisting", () => {
		it("creates a new chat when none exists", async () => {
			const user = await createUser(db);
			const repo = createChatRepository({ db: db.db });
			const chatId = asChatId(crypto.randomUUID());
			const createdAt = new Date("2024-01-15T10:30:00.000Z");

			const result = await repo.saveOrGetExisting({
				id: chatId,
				userId: user.id,
				title: "New chat",
				messageSid: null,
				createdAt,
			});

			expect(result.status).toBe("created");
			expect(result.chat.id).toBe(chatId);
			expect(result.chat.title).toBe("New chat");
		});

		it("returns existing chat when user already has one", async () => {
			const user = await createUser(db);
			const repo = createChatRepository({ db: db.db });
			const existingChatId = asChatId(crypto.randomUUID());
			const newChatId = asChatId(crypto.randomUUID());
			const createdAt = new Date("2024-01-15T10:30:00.000Z");

			await repo.save({
				id: existingChatId,
				userId: user.id,
				title: "Existing chat",
				messageSid: null,
				createdAt,
			});

			const result = await repo.saveOrGetExisting({
				id: newChatId,
				userId: user.id,
				title: "New chat attempt",
				messageSid: null,
				createdAt: new Date(),
			});

			expect(result.status).toBe("existing");
			expect(result.chat.id).toBe(existingChatId);
			expect(result.chat.title).toBe("Existing chat");
		});

		it("handles concurrent upsert attempts idempotently", async () => {
			const user = await createUser(db);
			const repo = createChatRepository({ db: db.db });
			const chatId1 = asChatId(crypto.randomUUID());
			const chatId2 = asChatId(crypto.randomUUID());
			const createdAt = new Date("2024-01-15T10:30:00.000Z");

			const [result1, result2] = await Promise.all([
				repo.saveOrGetExisting({
					id: chatId1,
					userId: user.id,
					title: "First attempt",
					messageSid: null,
					createdAt,
				}),
				repo.saveOrGetExisting({
					id: chatId2,
					userId: user.id,
					title: "Second attempt",
					messageSid: null,
					createdAt,
				}),
			]);

			expect(result1.chat.id).toBe(result2.chat.id);
			const statuses = [result1.status, result2.status].sort();
			expect(statuses).toEqual(["created", "existing"]);
		});
	});
});
