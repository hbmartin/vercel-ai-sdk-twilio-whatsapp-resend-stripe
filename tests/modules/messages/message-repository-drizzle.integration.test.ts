import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MESSAGE_SOURCE_VALUES } from "@/modules/messages/domain";
import { createMessageRepository } from "@/modules/messages/infrastructure/drizzle/message-repository-drizzle";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";
import { createChat, createUser } from "@/tests/support/test-data-builders";

describe("message repository (drizzle)", () => {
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

	it("saves and fetches messages by chat", async () => {
		const user = await createUser(db);
		const chatId = await createChat(db, user.id);
		const repo = createMessageRepository({ db: db.db });
		const messageId = crypto.randomUUID();

		await repo.save({
			messages: [
				{
					id: messageId,
					chatId,
					role: "user",
					source: MESSAGE_SOURCE_VALUES.whatsapp,
					parts: [{ type: "text", text: "Hello" }],
					attachments: [],
					metadata: null,
					createdAt: new Date(),
				},
			],
		});

		const messages = await repo.getByChatId({ chatId });
		expect(messages).toHaveLength(1);
		expect(messages[0]?.id).toBe(messageId);
	});

	it("fetches messages created after since timestamp", async () => {
		const user = await createUser(db);
		const chatId = await createChat(db, user.id);
		const repo = createMessageRepository({ db: db.db });
		const olderMessageId = crypto.randomUUID();
		const newerMessageId = crypto.randomUUID();
		const sinceTimestamp = new Date("2024-01-01T10:00:00.000Z");

		await repo.save({
			messages: [
				{
					id: olderMessageId,
					chatId,
					role: "user",
					source: MESSAGE_SOURCE_VALUES.whatsapp,
					parts: [{ type: "text", text: "Older" }],
					attachments: [],
					metadata: null,
					createdAt: new Date("2024-01-01T09:00:00.000Z"),
				},
				{
					id: newerMessageId,
					chatId,
					role: "assistant",
					source: MESSAGE_SOURCE_VALUES.ai,
					parts: [{ type: "text", text: "Newer" }],
					attachments: [],
					metadata: null,
					createdAt: new Date("2024-01-01T11:00:00.000Z"),
				},
			],
		});

		const messages = await repo.getByChatId({ chatId, since: sinceTimestamp });
		expect(messages).toHaveLength(1);
		expect(messages[0]?.id).toBe(newerMessageId);
	});

	it("fetches message by id", async () => {
		const user = await createUser(db);
		const chatId = await createChat(db, user.id);
		const repo = createMessageRepository({ db: db.db });
		const messageId = crypto.randomUUID();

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
					createdAt: new Date(),
				},
			],
		});

		const message = await repo.getById(messageId);
		expect(message?.id).toBe(messageId);
	});

	it("updates message metadata", async () => {
		const user = await createUser(db);
		const chatId = await createChat(db, user.id);
		const repo = createMessageRepository({ db: db.db });
		const messageId = crypto.randomUUID();

		await repo.save({
			messages: [
				{
					id: messageId,
					chatId,
					role: "assistant",
					source: MESSAGE_SOURCE_VALUES.whatsapp,
					parts: [],
					attachments: [],
					metadata: null,
					createdAt: new Date(),
				},
			],
		});

		await repo.updateMetadata({
			id: messageId,
			metadata: { sendStatus: "sent" },
		});

		const message = await repo.getById(messageId);
		expect(message?.metadata).toEqual({ sendStatus: "sent" });
	});

	it("updates message attachments", async () => {
		const user = await createUser(db);
		const chatId = await createChat(db, user.id);
		const repo = createMessageRepository({ db: db.db });
		const messageId = crypto.randomUUID();

		await repo.save({
			messages: [
				{
					id: messageId,
					chatId,
					role: "assistant",
					source: MESSAGE_SOURCE_VALUES.whatsapp,
					parts: [],
					attachments: [],
					metadata: null,
					createdAt: new Date(),
				},
			],
		});

		await repo.updateAttachments({
			id: messageId,
			attachments: [
				{
					name: "img.png",
					url: "https://example.com/img.png",
					contentType: "image/png",
				},
			],
		});

		const message = await repo.getById(messageId);
		expect(message?.attachments).toEqual([
			{
				name: "img.png",
				url: "https://example.com/img.png",
				contentType: "image/png",
			},
		]);
	});

	it("appends parts to a message", async () => {
		const user = await createUser(db);
		const chatId = await createChat(db, user.id);
		const repo = createMessageRepository({ db: db.db });
		const messageId = crypto.randomUUID();

		await repo.save({
			messages: [
				{
					id: messageId,
					chatId,
					role: "user",
					source: MESSAGE_SOURCE_VALUES.whatsapp,
					parts: [{ type: "text", text: "Hello" }],
					attachments: [],
					metadata: null,
					createdAt: new Date(),
				},
			],
		});

		await repo.appendParts({
			id: messageId,
			parts: [{ type: "text", text: " World" }],
		});

		const message = await repo.getById(messageId);
		expect(message?.parts).toEqual([
			{ type: "text", text: "Hello" },
			{ type: "text", text: " World" },
		]);
	});

	it("counts user messages in time window", async () => {
		const user = await createUser(db);
		const chatId = await createChat(db, user.id);
		const repo = createMessageRepository({ db: db.db });
		const messageId = crypto.randomUUID();

		await repo.save({
			messages: [
				{
					id: messageId,
					chatId,
					role: "user",
					source: MESSAGE_SOURCE_VALUES.whatsapp,
					parts: [],
					attachments: [],
					metadata: null,
					createdAt: new Date(),
				},
			],
		});

		const count = await repo.getUserMessageCount({
			userId: user.id,
			differenceInHours: 24,
		});
		expect(count).toBe(1);
	});

	it("uses injected clock for getUserMessageCount", async () => {
		const user = await createUser(db);
		const chatId = await createChat(db, user.id);
		let currentTime = new Date("2024-01-01T12:00:00.000Z");
		const clock = { now: () => currentTime };
		const repo = createMessageRepository({ db: db.db, clock });

		// Message created 12 hours before current time
		await repo.save({
			messages: [
				{
					id: crypto.randomUUID(),
					chatId,
					role: "user",
					source: MESSAGE_SOURCE_VALUES.whatsapp,
					parts: [],
					attachments: [],
					metadata: null,
					createdAt: new Date("2024-01-01T00:00:00.000Z"),
				},
			],
		});

		// Should be counted as it is within 24h
		const count = await repo.getUserMessageCount({
			userId: user.id,
			differenceInHours: 24,
		});
		expect(count).toBe(1);

		// Advance clock so the message is now 25 hours old
		currentTime = new Date("2024-01-02T01:00:00.000Z");
		const countAfter = await repo.getUserMessageCount({
			userId: user.id,
			differenceInHours: 24,
		});
		expect(countAfter).toBe(0);
	});

	it("returns message count with chat messages in a single call", async () => {
		const user = await createUser(db);
		const chatId = await createChat(db, user.id);
		const clock = { now: () => new Date("2024-01-02T00:00:00.000Z") };
		const repo = createMessageRepository({ db: db.db, clock });

		await repo.save({
			messages: [
				{
					id: crypto.randomUUID(),
					chatId,
					role: "user",
					source: MESSAGE_SOURCE_VALUES.whatsapp,
					parts: [],
					attachments: [],
					metadata: null,
					createdAt: new Date("2024-01-01T12:00:00.000Z"),
				},
				{
					id: crypto.randomUUID(),
					chatId,
					role: "assistant",
					source: MESSAGE_SOURCE_VALUES.ai,
					parts: [],
					attachments: [],
					metadata: null,
					createdAt: new Date("2024-01-01T12:01:00.000Z"),
				},
				{
					id: crypto.randomUUID(),
					chatId,
					role: "user",
					source: MESSAGE_SOURCE_VALUES.whatsapp,
					parts: [],
					attachments: [],
					metadata: null,
					createdAt: new Date("2024-01-01T13:00:00.000Z"),
				},
				{
					id: crypto.randomUUID(),
					chatId,
					role: "user",
					source: MESSAGE_SOURCE_VALUES.whatsapp,
					parts: [],
					attachments: [],
					metadata: null,
					createdAt: new Date("2023-12-31T23:59:00.000Z"),
				},
			],
		});

		const result = await repo.getUserMessageCountWithChatMessages({
			userId: user.id,
			chatId,
			differenceInHours: 24,
		});

		// messageCount counts only 'user' role messages within 24h (excludes message from 2023-12-31)
		expect(result.messageCount).toBe(2);
		// messages returns all messages from the chat, ordered by createdAt
		expect(result.messages).toHaveLength(4);
		// Oldest first: 2023-12-31, 2024-01-01 12:00, 12:01, 13:00
		expect(result.messages[0]?.role).toBe("user"); // 2023-12-31T23:59
		expect(result.messages[1]?.role).toBe("user"); // 2024-01-01T12:00
		expect(result.messages[2]?.role).toBe("assistant"); // 2024-01-01T12:01
		expect(result.messages[3]?.role).toBe("user"); // 2024-01-01T13:00
	});

	it("lists failed outbound messages by source", async () => {
		const user = await createUser(db);
		const chatId = await createChat(db, user.id);
		const repo = createMessageRepository({ db: db.db });
		const whatsappFailedId = crypto.randomUUID();
		const smsFailedId = crypto.randomUUID();

		await repo.save({
			messages: [
				{
					id: whatsappFailedId,
					chatId,
					role: "assistant",
					source: MESSAGE_SOURCE_VALUES.whatsapp,
					parts: [],
					attachments: [],
					metadata: {
						direction: "outbound",
						sendStatus: "failed",
					},
					createdAt: new Date(),
				},
				{
					id: smsFailedId,
					chatId,
					role: "assistant",
					source: MESSAGE_SOURCE_VALUES.sms,
					parts: [],
					attachments: [],
					metadata: {
						direction: "outbound",
						sendStatus: "failed",
					},
					createdAt: new Date(),
				},
			],
		});

		const failed = await repo.getFailedOutboundMessages({
			source: MESSAGE_SOURCE_VALUES.whatsapp,
		});
		expect(failed).toHaveLength(1);
		expect(failed[0]?.id).toBe(whatsappFailedId);
	});

	it("respects limit when listing failed outbound messages", async () => {
		const user = await createUser(db);
		const chatId = await createChat(db, user.id);
		const repo = createMessageRepository({ db: db.db });
		const baseTime = new Date("2024-01-01T12:00:00.000Z").getTime();

		const messages = Array.from({ length: 5 }, (_, index) => ({
			id: crypto.randomUUID(),
			chatId,
			role: "assistant",
			source: MESSAGE_SOURCE_VALUES.whatsapp,
			parts: [],
			attachments: [],
			metadata: {
				direction: "outbound",
				sendStatus: "failed",
			},
			createdAt: new Date(baseTime - index * 1000),
		}));

		await repo.save({ messages });

		const failed = await repo.getFailedOutboundMessages({
			source: MESSAGE_SOURCE_VALUES.whatsapp,
			limit: 3,
		});

		expect(failed).toHaveLength(3);
	});

	it("ignores newer successful messages when selecting failed outbound", async () => {
		const user = await createUser(db);
		const chatId = await createChat(db, user.id);
		const repo = createMessageRepository({ db: db.db });
		const baseTime = new Date("2024-01-01T12:00:00.000Z").getTime();

		const successfulMessages = Array.from({ length: 4 }, (_, index) => ({
			id: crypto.randomUUID(),
			chatId,
			role: "assistant",
			source: MESSAGE_SOURCE_VALUES.whatsapp,
			parts: [],
			attachments: [],
			metadata: {
				direction: "outbound",
				sendStatus: "sent",
			},
			createdAt: new Date(baseTime - index * 1000),
		}));

		const failedMessageIds = Array.from({ length: 2 }, () =>
			crypto.randomUUID(),
		);
		const failedMessages = failedMessageIds.map((id, index) => ({
			id,
			chatId,
			role: "assistant",
			source: MESSAGE_SOURCE_VALUES.whatsapp,
			parts: [],
			attachments: [],
			metadata: {
				direction: "outbound",
				sendStatus: "failed",
			},
			createdAt: new Date(baseTime - (index + 10) * 1000),
		}));

		await repo.save({ messages: [...successfulMessages, ...failedMessages] });

		const failed = await repo.getFailedOutboundMessages({
			source: MESSAGE_SOURCE_VALUES.whatsapp,
			limit: 2,
		});

		expect(failed).toHaveLength(2);
		expect(failed.map((message) => message.id)).toEqual(failedMessageIds);
	});

	it("returns the latest inbound waId for a chat", async () => {
		const user = await createUser(db);
		const chatId = await createChat(db, user.id);
		const repo = createMessageRepository({ db: db.db });

		await repo.save({
			messages: [
				{
					id: crypto.randomUUID(),
					chatId,
					role: "user",
					source: MESSAGE_SOURCE_VALUES.whatsapp,
					parts: [],
					attachments: [],
					metadata: { direction: "inbound", waId: "15550000001" },
					createdAt: new Date("2024-01-01T10:00:00.000Z"),
				},
				{
					id: crypto.randomUUID(),
					chatId,
					role: "assistant",
					source: MESSAGE_SOURCE_VALUES.whatsapp,
					parts: [],
					attachments: [],
					metadata: { direction: "outbound", waId: "15550000002" },
					createdAt: new Date("2024-01-01T11:00:00.000Z"),
				},
				{
					id: crypto.randomUUID(),
					chatId,
					role: "user",
					source: MESSAGE_SOURCE_VALUES.whatsapp,
					parts: [],
					attachments: [],
					metadata: { direction: "inbound", waId: "15550000003" },
					createdAt: new Date("2024-01-01T12:00:00.000Z"),
				},
			],
		});

		const waId = await repo.getLatestInboundWaIdByChatId({ chatId });
		expect(waId).toBe("15550000003");
	});

	it("returns undefined when no inbound waId exists", async () => {
		const user = await createUser(db);
		const chatId = await createChat(db, user.id);
		const repo = createMessageRepository({ db: db.db });

		await repo.save({
			messages: [
				{
					id: crypto.randomUUID(),
					chatId,
					role: "assistant",
					source: MESSAGE_SOURCE_VALUES.whatsapp,
					parts: [],
					attachments: [],
					metadata: { direction: "outbound" },
					createdAt: new Date("2024-01-01T10:00:00.000Z"),
				},
			],
		});

		const waId = await repo.getLatestInboundWaIdByChatId({ chatId });
		expect(waId).toBeUndefined();
	});
});
