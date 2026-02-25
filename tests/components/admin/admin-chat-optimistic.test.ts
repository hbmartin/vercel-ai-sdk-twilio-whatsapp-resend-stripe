import { describe, expect, it, vi } from "vitest";
import {
	appendMessage,
	createOptimisticMessage,
	mergePolledMessages,
	removeOptimisticMessage,
	replaceOptimisticMessage,
} from "@/components/admin/messages/admin-chat-optimistic";
import type { ChatMessage } from "@/modules/chats/domain/message-types";

vi.mock("@/lib/ids/uuid", () => ({
	generateUUID: vi.fn(() => "optimistic-id"),
}));

const buildMessage = (id: string, text: string): ChatMessage => ({
	id,
	role: "assistant",
	parts: [{ type: "text", text }],
});

describe("admin chat optimistic helpers", () => {
	it("creates an optimistic message with a stable id and no metadata", () => {
		const result = createOptimisticMessage({ text: "Hello there" });

		expect(result).toEqual({
			optimisticId: "optimistic-id",
			message: {
				id: "optimistic-id",
				role: "assistant",
				parts: [{ type: "text", text: "Hello there" }],
			},
		});
		expect(result.message.metadata).toBeUndefined();
	});

	it("appends an optimistic message to the end of the list", () => {
		const existing = buildMessage("message-1", "Earlier");
		const optimistic = buildMessage("optimistic-id", "Next");
		const messages = [existing];

		const result = appendMessage({
			messages,
			message: optimistic,
		});

		expect(result).toEqual([existing, optimistic]);
		expect(result).not.toBe(messages);
	});

	it("replaces an optimistic message when a match is found", () => {
		const optimistic = buildMessage("optimistic-id", "Pending");
		const confirmed = buildMessage("server-id", "Confirmed");
		const existing = buildMessage("message-2", "Earlier");

		const result = replaceOptimisticMessage({
			messages: [existing, optimistic],
			optimisticId: "optimistic-id",
			confirmedMessage: confirmed,
		});

		expect(result).toEqual([existing, confirmed]);
	});

	it("keeps the same array when replace cannot find the optimistic id", () => {
		const existing = buildMessage("message-1", "Hello");
		const messages = [existing];

		const result = replaceOptimisticMessage({
			messages,
			optimisticId: "missing-id",
			confirmedMessage: buildMessage("server-id", "Nope"),
		});

		expect(result).toBe(messages);
	});

	it("removes an optimistic message when a match is found", () => {
		const optimistic = buildMessage("optimistic-id", "Pending");
		const existing = buildMessage("message-2", "Earlier");

		const result = removeOptimisticMessage({
			messages: [existing, optimistic],
			optimisticId: "optimistic-id",
		});

		expect(result).toEqual([existing]);
	});

	it("keeps the same array when remove cannot find the optimistic id", () => {
		const existing = buildMessage("message-1", "Hello");
		const messages = [existing];

		const result = removeOptimisticMessage({
			messages,
			optimisticId: "missing-id",
		});

		expect(result).toBe(messages);
	});

	describe("mergePolledMessages", () => {
		it("appends genuinely new messages and signals hasNew", () => {
			const existing = [buildMessage("m1", "First")];
			const polled = [buildMessage("m2", "Second")];

			const result = mergePolledMessages({ existing, polled });

			expect(result.hasNew).toBe(true);
			expect(result.messages).toEqual([...existing, ...polled]);
		});

		it("returns the original array when all polled messages already exist", () => {
			const existing = [buildMessage("m1", "First")];
			const polled = [buildMessage("m1", "First")];

			const result = mergePolledMessages({ existing, polled });

			expect(result.hasNew).toBe(false);
			expect(result.messages).toBe(existing);
		});

		it("filters out duplicates while keeping new ones", () => {
			const existing = [
				buildMessage("m1", "First"),
				buildMessage("m2", "Second"),
			];
			const polled = [
				buildMessage("m2", "Second"),
				buildMessage("m3", "Third"),
			];

			const result = mergePolledMessages({ existing, polled });

			expect(result.hasNew).toBe(true);
			expect(result.messages).toEqual([
				...existing,
				buildMessage("m3", "Third"),
			]);
		});

		it("replaces existing messages when polled content changed", () => {
			const existing = [buildMessage("m1", "Original text")];
			const polled = [buildMessage("m1", "Transcribed text")];

			const result = mergePolledMessages({ existing, polled });

			expect(result.hasNew).toBe(true);
			expect(result.messages).toEqual(polled);
		});

		it("handles empty polled array", () => {
			const existing = [buildMessage("m1", "First")];

			const result = mergePolledMessages({ existing, polled: [] });

			expect(result.hasNew).toBe(false);
			expect(result.messages).toBe(existing);
		});

		it("handles empty existing array by returning all polled messages", () => {
			const polled = [
				buildMessage("m1", "First"),
				buildMessage("m2", "Second"),
			];

			const result = mergePolledMessages({ existing: [], polled });

			expect(result.hasNew).toBe(true);
			expect(result.messages).toEqual(polled);
		});
	});
});
