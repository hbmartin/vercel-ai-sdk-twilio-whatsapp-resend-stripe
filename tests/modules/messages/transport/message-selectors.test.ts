import type { UIMessage } from "ai";
import { describe, expect, it } from "vitest";
import {
	getMostRecentUserMessage,
	getTrailingMessageId,
} from "@/modules/messages/transport/message-selectors";

describe("modules/messages/transport/message-selectors", () => {
	describe("getMostRecentUserMessage", () => {
		it("returns the last user message", () => {
			const messages: UIMessage[] = [
				{ id: "1", role: "user", parts: [], createdAt: new Date() },
				{ id: "2", role: "assistant", parts: [], createdAt: new Date() },
				{ id: "3", role: "user", parts: [], createdAt: new Date() },
			];
			const result = getMostRecentUserMessage(messages);
			expect(result?.id).toBe("3");
		});

		it("returns undefined when no user messages exist", () => {
			const messages: UIMessage[] = [
				{ id: "1", role: "assistant", parts: [], createdAt: new Date() },
			];
			const result = getMostRecentUserMessage(messages);
			expect(result).toBeUndefined();
		});
	});

	describe("getTrailingMessageId", () => {
		it("returns id of the last message", () => {
			const messages = [
				{ id: "msg-1", role: "assistant" as const, content: [] },
				{ id: "msg-2", role: "assistant" as const, content: [] },
			];
			const result = getTrailingMessageId({ messages });
			expect(result).toBe("msg-2");
		});

		it("returns null for empty messages array", () => {
			const result = getTrailingMessageId({ messages: [] });
			expect(result).toBeNull();
		});
	});
});
