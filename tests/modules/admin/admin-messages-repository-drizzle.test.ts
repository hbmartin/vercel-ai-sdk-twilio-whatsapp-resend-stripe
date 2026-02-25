import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createAdminMessagesRepository } from "@/modules/admin/infrastructure/drizzle/admin-messages-repository-drizzle";
import { asChatId, asUserId } from "@/modules/kernel/domain/ids";
import {
	chat as chatTable,
	message as messageTable,
	user as userTable,
} from "@/modules/kernel/infrastructure/db/schema";
import { MESSAGE_SOURCE_VALUES } from "@/modules/messages/domain";
import { createPgliteTestDatabase } from "@/tests/support/pglite-test-db";

describe("createAdminMessagesRepository", () => {
	let db: Awaited<ReturnType<typeof createPgliteTestDatabase>>;

	beforeAll(async () => {
		db = await createPgliteTestDatabase();
	});

	beforeEach(async () => {
		await db.truncate();
	});

	afterAll(async () => {
		await db.close();
	});

	it("lists users with chats and resolves chat owner", async () => {
		const userId = crypto.randomUUID();
		const chatId = crypto.randomUUID();
		await db.db.insert(userTable).values({
			id: userId,
			name: "Message User",
			email: "message-user@example.com",
			phone: "+15550000004",
			kind: "internal",
			status: "active",
			password: "hashed",
		});
		await db.db.insert(chatTable).values({
			id: chatId,
			userId,
			title: "Admin Chat",
			createdAt: new Date("2024-01-01T00:00:00.000Z"),
			messageSid: null,
			lastContext: null,
		});
		await db.db.insert(messageTable).values({
			id: crypto.randomUUID(),
			chatId,
			role: "assistant",
			source: MESSAGE_SOURCE_VALUES.ai,
			parts: [{ type: "text", text: "hello" }],
			attachments: [],
			metadata: { direction: "inbound", waId: "123456" },
			createdAt: new Date("2024-01-01T00:01:00.000Z"),
		});

		const repo = createAdminMessagesRepository({ db: db.db });
		const list = await repo.listUsersWithChats({ page: 1, limit: 10 });
		expect(list.users).toHaveLength(1);
		const owner = await repo.getChatOwner(chatId);
		expect(owner?.id).toBe(userId);
	});

	it("returns user chats with pagination", async () => {
		const userId = crypto.randomUUID();
		const chatId = crypto.randomUUID();
		await db.db.insert(userTable).values({
			id: userId,
			name: "Chat User",
			email: "chat-user@example.com",
			phone: "+15550000010",
			kind: "internal",
			status: "active",
			password: "hashed",
		});
		await db.db.insert(chatTable).values({
			id: chatId,
			userId,
			title: "User Chat",
			createdAt: new Date("2024-02-01T00:00:00.000Z"),
			messageSid: null,
			lastContext: null,
		});
		await db.db.insert(messageTable).values({
			id: crypto.randomUUID(),
			chatId,
			role: "user",
			source: MESSAGE_SOURCE_VALUES.whatsapp,
			parts: [{ type: "text", text: "hi" }],
			attachments: [],
			metadata: null,
			createdAt: new Date("2024-02-01T00:01:00.000Z"),
		});

		const repo = createAdminMessagesRepository({ db: db.db });
		const result = await repo.getUserChats({
			userId: asUserId(userId),
			page: 1,
			limit: 10,
		});

		expect(result.user).toBeDefined();
		expect(result.user?.id).toBe(userId);
		expect(result.chats).toHaveLength(1);
		expect(result.chats[0]?.title).toBe("User Chat");
		expect(result.total).toBe(1);
	});

	it("returns chat messages for a user", async () => {
		const userId = crypto.randomUUID();
		const chatId = crypto.randomUUID();
		await db.db.insert(userTable).values({
			id: userId,
			name: "Msg User",
			email: "msg-user@example.com",
			phone: "+15550000020",
			kind: "internal",
			status: "active",
			password: "hashed",
		});
		await db.db.insert(chatTable).values({
			id: chatId,
			userId,
			title: "Msg Chat",
			createdAt: new Date("2024-03-01T00:00:00.000Z"),
			messageSid: null,
			lastContext: null,
		});
		await db.db.insert(messageTable).values({
			id: crypto.randomUUID(),
			chatId,
			role: "user",
			source: MESSAGE_SOURCE_VALUES.whatsapp,
			parts: [{ type: "text", text: "test message" }],
			attachments: [],
			metadata: null,
			createdAt: new Date("2024-03-01T00:01:00.000Z"),
		});

		const repo = createAdminMessagesRepository({ db: db.db });
		const result = await repo.getUserChatMessages({
			chatId: asChatId(chatId),
			targetUserId: asUserId(userId),
		});

		expect(result.outcome).toBe("ok");
		if (result.outcome === "ok") {
			expect(result.messages).toHaveLength(1);
			expect(result.user.id).toBe(userId);
		}
	});

	it("returns chat_not_found for getUserChatMessages with bad chatId", async () => {
		const repo = createAdminMessagesRepository({ db: db.db });
		const result = await repo.getUserChatMessages({
			chatId: asChatId(crypto.randomUUID()),
			targetUserId: asUserId(crypto.randomUUID()),
		});

		expect(result.outcome).toBe("chat_not_found");
	});

	it("returns user with latest inbound waId", async () => {
		const userId = crypto.randomUUID();
		const chatId = crypto.randomUUID();
		await db.db.insert(userTable).values({
			id: userId,
			name: "WaId User",
			email: "waid-user@example.com",
			phone: "+15550000030",
			kind: "internal",
			status: "active",
			password: "hashed",
		});
		await db.db.insert(chatTable).values({
			id: chatId,
			userId,
			title: "WaId Chat",
			createdAt: new Date("2024-04-01T00:00:00.000Z"),
			messageSid: null,
			lastContext: null,
		});
		await db.db.insert(messageTable).values({
			id: crypto.randomUUID(),
			chatId,
			role: "user",
			source: MESSAGE_SOURCE_VALUES.whatsapp,
			parts: [{ type: "text", text: "inbound msg" }],
			attachments: [],
			metadata: { direction: "inbound", waId: "15550000030" },
			createdAt: new Date("2024-04-01T00:01:00.000Z"),
		});

		const repo = createAdminMessagesRepository({ db: db.db });
		const result = await repo.getChatUserWithLatestInboundWaId(
			asChatId(chatId),
		);

		expect(result.outcome).toBe("ok");
		if (result.outcome === "ok") {
			expect(result.user.id).toBe(userId);
			expect(result.waId).toBe("15550000030");
		}
	});

	it("returns chat_not_found for getChatUserWithLatestInboundWaId with bad chatId", async () => {
		const repo = createAdminMessagesRepository({ db: db.db });
		const result = await repo.getChatUserWithLatestInboundWaId(
			asChatId(crypto.randomUUID()),
		);

		expect(result.outcome).toBe("chat_not_found");
	});

	it("returns forbidden for chat messages when target user does not own chat", async () => {
		const ownerUserId = crypto.randomUUID();
		const otherUserId = crypto.randomUUID();
		const chatId = crypto.randomUUID();

		await db.db.insert(userTable).values([
			{
				id: ownerUserId,
				name: "Owner User",
				email: "owner-user@example.com",
				phone: "+15550000040",
				kind: "internal",
				status: "active",
				password: "hashed",
			},
			{
				id: otherUserId,
				name: "Other User",
				email: "other-user@example.com",
				phone: "+15550000041",
				kind: "internal",
				status: "active",
				password: "hashed",
			},
		]);

		await db.db.insert(chatTable).values({
			id: chatId,
			userId: ownerUserId,
			title: "Private Chat",
			createdAt: new Date("2024-05-01T00:00:00.000Z"),
			messageSid: null,
			lastContext: null,
		});

		const repo = createAdminMessagesRepository({ db: db.db });
		const result = await repo.getUserChatMessages({
			chatId: asChatId(chatId),
			targetUserId: asUserId(otherUserId),
		});

		expect(result.outcome).toBe("forbidden");
	});

	it("returns null owner for unknown chat", async () => {
		const repo = createAdminMessagesRepository({ db: db.db });
		const owner = await repo.getChatOwner(asChatId(crypto.randomUUID()));

		expect(owner).toBeNull();
	});
});
