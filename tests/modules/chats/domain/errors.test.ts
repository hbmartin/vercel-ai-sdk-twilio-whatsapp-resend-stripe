import { describe, expect, it } from "vitest";
import {
	ChatCursorNotFoundError,
	ChatExistingChatMissingError,
	ChatInsertFailedError,
} from "@/modules/chats/domain";
import { asChatId, asMessageSid, asUserId } from "@/modules/kernel/domain";

describe("chat domain errors", () => {
	it("creates ChatCursorNotFoundError with chat id", () => {
		const chatId = asChatId("chat-1");
		const error = new ChatCursorNotFoundError(chatId);

		expect(error.name).toBe("ChatCursorNotFoundError");
		expect(error.code).toBe("chats.cursor_not_found");
		expect(error.category).toBe("not_found");
		expect(error.message).toBe("Chat with id chat-1 not found");
		expect(error.details).toEqual({ chatId });
	});

	it("creates ChatExistingChatMissingError with context", () => {
		const error = new ChatExistingChatMissingError({
			chatId: asChatId("chat-2"),
			userId: asUserId("user-2"),
		});

		expect(error.name).toBe("ChatExistingChatMissingError");
		expect(error.code).toBe("chats.conflict_missing_existing");
		expect(error.category).toBe("system");
		expect(error.message).toBe("Conflict occurred but no existing chat found");
		expect(error.details).toEqual({
			chatId: "chat-2",
			userId: "user-2",
		});
	});

	it("creates ChatInsertFailedError with context", () => {
		const error = new ChatInsertFailedError({
			chatId: asChatId("chat-3"),
			userId: asUserId("user-3"),
			messageSid: asMessageSid("SM00000000000000000000000000000123"),
		});

		expect(error.name).toBe("ChatInsertFailedError");
		expect(error.code).toBe("chats.insert_failed");
		expect(error.category).toBe("system");
		expect(error.message).toBe("No row returned from chat insert");
		expect(error.details).toEqual({
			chatId: "chat-3",
			userId: "user-3",
			messageSid: "SM00000000000000000000000000000123",
		});
	});
});
