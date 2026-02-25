import { describe, expect, it } from "vitest";
import {
	convertToUIMessage,
	convertToUIMessages,
} from "@/modules/chats/domain/message-ui-mappers";
import type { Attachment } from "@/modules/kernel/domain";
import { asChatId } from "@/modules/kernel/domain";
import type { Message } from "@/modules/messages/domain";
import { MESSAGE_SOURCE_VALUES } from "@/modules/messages/domain/message-source";

function createMessage(
	parts: unknown[],
	attachments: Attachment[] = [],
): Message {
	return {
		id: "msg-1",
		chatId: asChatId("chat-1"),
		role: "user",
		source: MESSAGE_SOURCE_VALUES.whatsapp,
		parts: parts as Message["parts"],
		attachments,
		metadata: null,
		createdAt: new Date("2024-01-15T12:00:00Z"),
	};
}

describe("modules/messages/application/message-ui-mappers", () => {
	describe("convertToUIMessage", () => {
		it("converts a single message to UI message", () => {
			const message = createMessage([{ type: "text", text: "Hello" }]);

			const result = convertToUIMessage(message);

			expect(result.id).toBe("msg-1");
			expect(result.role).toBe("user");
			expect(result.parts).toEqual([{ type: "text", text: "Hello" }]);
			expect(result.metadata?.createdAt).toMatch(
				/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/,
			);
			expect(result.metadata?.source).toBe("whatsapp");
		});

		it("handles assistant role", () => {
			const message: Message = {
				...createMessage([{ type: "text", text: "Response" }]),
				role: "assistant",
			};

			const result = convertToUIMessage(message);

			expect(result.role).toBe("assistant");
		});
	});

	describe("convertToUIMessages", () => {
		it("converts messages to UI messages", () => {
			const createdAt = new Date("2024-01-15T12:00:00Z");
			const messages: Message[] = [
				{
					id: "msg-1",
					chatId: asChatId("chat-1"),
					role: "user",
					source: MESSAGE_SOURCE_VALUES.whatsapp,
					parts: [{ type: "text", text: "Hello" }],
					attachments: [],
					metadata: null,
					createdAt,
				},
			];

			const result = convertToUIMessages(messages);

			expect(result).toHaveLength(1);
			expect(result[0]?.id).toBe("msg-1");
			expect(result[0]?.role).toBe("user");
			expect(result[0]?.parts).toEqual([{ type: "text", text: "Hello" }]);
			expect(result[0]?.metadata?.createdAt).toMatch(
				/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/,
			);
		});

		it("converts multiple messages", () => {
			const messages: Message[] = [
				createMessage([{ type: "text", text: "First" }]),
				{
					...createMessage([{ type: "text", text: "Second" }]),
					id: "msg-2",
					role: "assistant",
				},
			];

			const result = convertToUIMessages(messages);

			expect(result).toHaveLength(2);
			expect(result[0]?.parts[0]).toEqual({ type: "text", text: "First" });
			expect(result[1]?.parts[0]).toEqual({ type: "text", text: "Second" });
		});

		it("filters out invalid parts", () => {
			const messages: Message[] = [
				{
					id: "msg-1",
					chatId: asChatId("chat-1"),
					role: "user",
					source: MESSAGE_SOURCE_VALUES.whatsapp,
					parts: [
						{ type: "text", text: "Valid" },
						{ type: "unknown", data: "invalid" },
					],
					attachments: [],
					metadata: null,
					createdAt: new Date(),
				},
			];

			const result = convertToUIMessages(messages);

			expect(result[0]?.parts).toHaveLength(1);
			expect(result[0]?.parts[0]).toEqual({ type: "text", text: "Valid" });
		});
	});

	describe("part type validation", () => {
		describe("text parts", () => {
			it("accepts valid text part", () => {
				const message = createMessage([{ type: "text", text: "Hello" }]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(1);
			});

			it("rejects text part without text field", () => {
				const message = createMessage([{ type: "text" }]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(0);
			});

			it("rejects text part with non-string text", () => {
				const message = createMessage([{ type: "text", text: 123 }]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(0);
			});
		});

		describe("reasoning parts", () => {
			it("accepts valid reasoning part", () => {
				const message = createMessage([
					{ type: "reasoning", text: "Thinking..." },
				]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(1);
			});

			it("rejects reasoning part without text field", () => {
				const message = createMessage([{ type: "reasoning" }]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(0);
			});
		});

		describe("file parts", () => {
			it("accepts valid file part", () => {
				const message = createMessage([
					{ type: "file", mediaType: "image/png", url: "https://example.com" },
				]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(1);
			});

			it("rejects file part without mediaType", () => {
				const message = createMessage([
					{ type: "file", url: "https://example.com" },
				]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(0);
			});

			it("rejects file part without url", () => {
				const message = createMessage([
					{ type: "file", mediaType: "image/png" },
				]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(0);
			});
		});

		describe("source-url parts", () => {
			it("accepts valid source-url part", () => {
				const message = createMessage([
					{ type: "source-url", sourceId: "src-1", url: "https://example.com" },
				]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(1);
			});

			it("rejects source-url part without sourceId", () => {
				const message = createMessage([
					{ type: "source-url", url: "https://example.com" },
				]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(0);
			});

			it("rejects source-url part without url", () => {
				const message = createMessage([
					{ type: "source-url", sourceId: "src-1" },
				]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(0);
			});
		});

		describe("source-document parts", () => {
			it("accepts valid source-document part", () => {
				const message = createMessage([
					{
						type: "source-document",
						sourceId: "src-1",
						mediaType: "application/pdf",
						title: "Document",
					},
				]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(1);
			});

			it("rejects source-document part missing required fields", () => {
				const message = createMessage([
					{ type: "source-document", sourceId: "src-1", mediaType: "pdf" },
				]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(0);
			});
		});

		describe("step-start parts", () => {
			it("accepts step-start part", () => {
				const message = createMessage([{ type: "step-start" }]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(1);
			});
		});

		describe("dynamic-tool parts", () => {
			it("accepts valid dynamic-tool part", () => {
				const message = createMessage([
					{
						type: "dynamic-tool",
						toolName: "calculator",
						toolCallId: "call-1",
					},
				]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(1);
			});

			it("rejects dynamic-tool part without toolName", () => {
				const message = createMessage([
					{ type: "dynamic-tool", toolCallId: "call-1" },
				]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(0);
			});

			it("rejects dynamic-tool part without toolCallId", () => {
				const message = createMessage([
					{ type: "dynamic-tool", toolName: "calculator" },
				]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(0);
			});
		});

		describe("tool invocation parts (tool-*)", () => {
			it("accepts valid tool invocation part", () => {
				const message = createMessage([
					{ type: "tool-listUpcomingEvents", toolCallId: "call-1", args: {} },
				]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(1);
			});

			it("rejects tool invocation part without toolCallId", () => {
				const message = createMessage([
					{ type: "tool-listUpcomingEvents", args: {} },
				]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(0);
			});
		});

		describe("data parts (data-*)", () => {
			it("accepts valid data part with data field", () => {
				const message = createMessage([
					{ type: "data-textDelta", data: { delta: "hello" } },
				]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(1);
			});

			it("rejects data part without data field", () => {
				const message = createMessage([{ type: "data-textDelta" }]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(0);
			});
		});

		describe("edge cases", () => {
			it("rejects null parts", () => {
				const message = createMessage([null, { type: "text", text: "Valid" }]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(1);
			});

			it("rejects parts without type field", () => {
				const message = createMessage([
					{ text: "No type" },
					{ type: "text", text: "Valid" },
				]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(1);
			});

			it("rejects parts with non-string type", () => {
				const message = createMessage([
					{ type: 123, text: "Invalid type" },
					{ type: "text", text: "Valid" },
				]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(1);
			});

			it("rejects primitive parts", () => {
				const message = createMessage([
					"string",
					123,
					true,
					{ type: "text", text: "Valid" },
				]);
				const result = convertToUIMessage(message);
				expect(result.parts).toHaveLength(1);
			});
		});
	});

	describe("attachment merging", () => {
		it("converts attachments to file parts when parts has none", () => {
			const message = createMessage(
				[{ type: "text", text: "Hello" }],
				[
					{
						name: "audio.oga",
						url: "https://example.com/audio.oga",
						contentType: "audio/ogg",
					},
				],
			);

			const result = convertToUIMessage(message);

			expect(result.parts).toHaveLength(2);
			expect(result.parts[0]).toEqual({
				type: "file",
				mediaType: "audio/ogg",
				filename: "audio.oga",
				url: "https://example.com/audio.oga",
			});
			expect(result.parts[1]).toEqual({ type: "text", text: "Hello" });
		});

		it("deduplicates attachments already present as file parts", () => {
			const url = "https://example.com/audio.oga";
			const message = createMessage(
				[
					{ type: "file", mediaType: "audio/ogg", url },
					{ type: "text", text: "Hello" },
				],
				[{ name: "audio.oga", url, contentType: "audio/ogg" }],
			);

			const result = convertToUIMessage(message);

			const fileParts = result.parts.filter((p) => p.type === "file");
			expect(fileParts).toHaveLength(1);
		});

		it("merges multiple attachments", () => {
			const message = createMessage(
				[{ type: "text", text: "Hello" }],
				[
					{
						name: "audio.oga",
						url: "https://example.com/audio.oga",
						contentType: "audio/ogg",
					},
					{
						name: "photo.jpg",
						url: "https://example.com/photo.jpg",
						contentType: "image/jpeg",
					},
				],
			);

			const result = convertToUIMessage(message);

			expect(result.parts).toHaveLength(3);
			expect(result.parts[0]).toMatchObject({
				type: "file",
				mediaType: "audio/ogg",
			});
			expect(result.parts[1]).toMatchObject({
				type: "file",
				mediaType: "image/jpeg",
			});
			expect(result.parts[2]).toMatchObject({ type: "text", text: "Hello" });
		});

		it("handles empty attachments array", () => {
			const message = createMessage([{ type: "text", text: "Hello" }], []);

			const result = convertToUIMessage(message);

			expect(result.parts).toHaveLength(1);
		});

		it("excludes attachments with Twilio API URLs", () => {
			const message = createMessage(
				[{ type: "text", text: "Hello" }],
				[
					{
						name: "audio.oga",
						url: "https://api.twilio.com/2010-04-01/Accounts/AC123/Messages/MM456/Media/ME789",
						contentType: "audio/ogg",
					},
					{
						name: "migrated.oga",
						url: "https://example.com/migrated.oga",
						contentType: "audio/ogg",
					},
				],
			);

			const result = convertToUIMessage(message);

			const fileParts = result.parts.filter((p) => p.type === "file");
			expect(fileParts).toHaveLength(1);
			expect(fileParts[0]).toMatchObject({
				url: "https://example.com/migrated.oga",
			});
		});
	});
});
