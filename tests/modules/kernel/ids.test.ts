import { describe, expect, it } from "vitest";
import {
	asChatId,
	asMessageSid,
	asUserId,
	type ChatId,
	type MessageSid,
	type UserId,
} from "@/modules/kernel/domain/ids";

describe("ChatId", () => {
	it("creates a ChatId from a string", () => {
		const id = asChatId("chat-123");

		expect(id).toBe("chat-123");
		expect(typeof id).toBe("string");
	});

	it("preserves string operations", () => {
		const id = asChatId("chat-abc-123");

		expect(id.startsWith("chat-")).toBe(true);
		expect(id.length).toBe(12);
	});

	it("can be used as a string in comparisons", () => {
		const id1 = asChatId("chat-1");
		const id2 = asChatId("chat-1");
		const id3 = asChatId("chat-2");

		expect(id1).toBe(id2);
		expect(id1).not.toBe(id3);
	});
});

describe("UserId", () => {
	it("creates a UserId from a string", () => {
		const id = asUserId("user-456");

		expect(id).toBe("user-456");
		expect(typeof id).toBe("string");
	});

	it("preserves string operations", () => {
		const id = asUserId("user-xyz-789");

		expect(id.startsWith("user-")).toBe(true);
		expect(id.length).toBe(12);
	});

	it("can be used as a string in comparisons", () => {
		const id1 = asUserId("user-1");
		const id2 = asUserId("user-1");
		const id3 = asUserId("user-2");

		expect(id1).toBe(id2);
		expect(id1).not.toBe(id3);
	});
});

describe("MessageSid", () => {
	it("creates a MessageSid from a string with SM prefix", () => {
		const id = asMessageSid("SM00000000000000000000000000000001");

		expect(id).toBe("SM00000000000000000000000000000001");
		expect(typeof id).toBe("string");
	});

	it("creates a MessageSid from a string with MM prefix", () => {
		const id = asMessageSid("MM00000000000000000000000000000001");

		expect(id).toBe("MM00000000000000000000000000000001");
		expect(typeof id).toBe("string");
	});

	it("preserves string operations", () => {
		const id = asMessageSid("SMabcdef0123456789abcdef0123456789");

		expect(id.startsWith("SM")).toBe(true);
		expect(id.length).toBe(34);
	});

	it("throws error for invalid format", () => {
		expect(() => asMessageSid("CH123")).toThrow("Invalid MessageSid: CH123");
		expect(() => asMessageSid("SM123")).toThrow("Invalid MessageSid: SM123");
		expect(() => asMessageSid("")).toThrow("Invalid MessageSid: ");
	});
});

describe("Type safety", () => {
	it("branded types are compatible with string at runtime", () => {
		const chatId: ChatId = asChatId("chat-id");
		const userId: UserId = asUserId("user-id");
		const messageSid: MessageSid = asMessageSid(
			"SM00000000000000000000000000000789",
		);

		const chatIdAsString: string = chatId;
		const userIdAsString: string = userId;
		const twilioAsString: string = messageSid;

		expect(chatIdAsString).toBe("chat-id");
		expect(userIdAsString).toBe("user-id");
		expect(twilioAsString).toBe("SM00000000000000000000000000000789");
	});
});
