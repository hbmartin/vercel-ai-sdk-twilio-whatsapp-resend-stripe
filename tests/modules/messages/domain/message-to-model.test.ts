import { describe, expect, it } from "vitest";
import {
	type Attachment,
	asChatId,
	asMessageId,
} from "@/modules/kernel/domain";
import {
	convertDbMessagesToModelMessages,
	MESSAGE_SOURCE_VALUES,
	type Message,
} from "@/modules/messages";

function createMessage(params: {
	role: Message["role"];
	parts: Message["parts"];
	attachments?: Attachment[];
}): Message {
	return {
		id: asMessageId("msg-1"),
		chatId: asChatId("chat-1"),
		role: params.role,
		source: MESSAGE_SOURCE_VALUES.whatsapp,
		parts: params.parts,
		attachments: params.attachments ?? [],
		metadata: null,
		createdAt: new Date("2024-01-01T00:00:00.000Z"),
	};
}

describe("convertDbMessagesToModelMessages", () => {
	it("ignores file parts from message parts for user messages", () => {
		const messages = [
			createMessage({
				role: "user",
				parts: [
					{
						type: "file",
						mediaType: "image/png",
						url: "https://example.com/a.png",
					},
					{ type: "text", text: "hello" },
				],
			}),
		];

		const result = convertDbMessagesToModelMessages(messages);

		expect(result).toEqual([{ role: "user", content: "hello" }]);
	});

	it("ignores message attachments entirely", () => {
		const messages = [
			createMessage({
				role: "assistant",
				parts: [{ type: "text", text: "response" }],
				attachments: [
					{
						name: "invoice.pdf",
						url: "https://example.com/invoice.pdf",
						contentType: "application/pdf",
					},
				],
			}),
		];

		const result = convertDbMessagesToModelMessages(messages);

		expect(result).toEqual([{ role: "assistant", content: "response" }]);
	});

	it("returns empty text content when parts are empty", () => {
		const result = convertDbMessagesToModelMessages([
			createMessage({ role: "system", parts: [] }),
		]);

		expect(result).toEqual([{ role: "system", content: "" }]);
	});

	it("preserves message roles", () => {
		const result = convertDbMessagesToModelMessages([
			createMessage({
				role: "user",
				parts: [{ type: "text", text: "user text" }],
			}),
			createMessage({
				role: "assistant",
				parts: [{ type: "text", text: "assistant text" }],
			}),
			createMessage({
				role: "system",
				parts: [{ type: "text", text: "system text" }],
			}),
		]);

		expect(result.map((message) => message.role)).toEqual([
			"user",
			"assistant",
			"system",
		]);
	});

	it("joins multiple text parts with newlines", () => {
		const result = convertDbMessagesToModelMessages([
			createMessage({
				role: "user",
				parts: [
					{ type: "text", text: "line 1" },
					{ type: "text", text: "line 2" },
				],
			}),
		]);

		expect(result).toEqual([{ role: "user", content: "line 1\nline 2" }]);
	});

	it("keeps tool results for tool messages", () => {
		const result = convertDbMessagesToModelMessages([
			createMessage({
				role: "tool",
				parts: [
					{ type: "text", text: "ignored" },
					{
						type: "tool-result",
						toolCallId: "call_1",
						toolName: "lookupOrder",
						output: { type: "text", value: "ok" },
					},
				],
			}),
		]);

		expect(result).toEqual([
			{
				role: "tool",
				content: [
					{
						type: "tool-result",
						toolCallId: "call_1",
						toolName: "lookupOrder",
						output: { type: "text", value: "ok" },
					},
				],
			},
		]);
	});

	it("drops tool-result parts with invalid output shape", () => {
		const result = convertDbMessagesToModelMessages([
			createMessage({
				role: "tool",
				parts: [
					{
						type: "tool-result",
						toolCallId: "call_bad",
						toolName: "lookupOrder",
						output: "raw string output",
					},
					{
						type: "tool-result",
						toolCallId: "call_good",
						toolName: "lookupOrder",
						output: { type: "json", value: { status: "ok" } },
					},
				],
			}),
		]);

		expect(result).toEqual([
			{
				role: "tool",
				content: [
					{
						type: "tool-result",
						toolCallId: "call_good",
						toolName: "lookupOrder",
						output: { type: "json", value: { status: "ok" } },
					},
				],
			},
		]);
	});

	it("preserves providerOptions in tool-result parts", () => {
		const result = convertDbMessagesToModelMessages([
			createMessage({
				role: "tool",
				parts: [
					{
						type: "tool-result",
						toolCallId: "call_2",
						toolName: "lookupOrder",
						output: { type: "json", value: { status: "ok" } },
						providerOptions: {
							openai: { cacheControl: { type: "ephemeral" } },
						},
					},
				],
			}),
		]);

		expect(result).toEqual([
			{
				role: "tool",
				content: [
					{
						type: "tool-result",
						toolCallId: "call_2",
						toolName: "lookupOrder",
						output: { type: "json", value: { status: "ok" } },
						providerOptions: {
							openai: { cacheControl: { type: "ephemeral" } },
						},
					},
				],
			},
		]);
	});

	it("preserves tool-result content output variants", () => {
		const result = convertDbMessagesToModelMessages([
			createMessage({
				role: "tool",
				parts: [
					{
						type: "tool-result",
						toolCallId: "call_content",
						toolName: "renderPreview",
						output: {
							type: "content",
							value: [
								{ type: "text", text: "Preview ready" },
								{
									type: "image-url",
									url: "https://example.com/preview.png",
								},
							],
						},
					},
				],
			}),
		]);

		expect(result).toEqual([
			{
				role: "tool",
				content: [
					{
						type: "tool-result",
						toolCallId: "call_content",
						toolName: "renderPreview",
						output: {
							type: "content",
							value: [
								{ type: "text", text: "Preview ready" },
								{
									type: "image-url",
									url: "https://example.com/preview.png",
								},
							],
						},
					},
				],
			},
		]);
	});
});
