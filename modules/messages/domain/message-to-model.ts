import type { ModelMessage, ToolModelMessage, ToolResultPart } from "ai";
import { z } from "zod";
import type { Message } from "./message";

type JsonPrimitive = string | number | boolean | null;
type JsonValue = JsonPrimitive | JsonValue[] | JsonObject;
interface JsonObject {
	[key: string]: JsonValue;
}

const textPartSchema = z.object({
	type: z.literal("text"),
	text: z.string(),
});

const providerFileIdSchema = z.union([
	z.string(),
	z.record(z.string(), z.string()),
]);

const toolResultContentPartSchema = z.discriminatedUnion("type", [
	z
		.object({
			type: z.literal("text"),
			text: z.string(),
		})
		.passthrough(),
	z
		.object({
			type: z.literal("media"),
			data: z.string(),
			mediaType: z.string(),
		})
		.passthrough(),
	z
		.object({
			type: z.literal("file-data"),
			data: z.string(),
			mediaType: z.string(),
		})
		.passthrough(),
	z
		.object({
			type: z.literal("file-url"),
			url: z.string(),
		})
		.passthrough(),
	z
		.object({
			type: z.literal("file-id"),
			fileId: providerFileIdSchema,
		})
		.passthrough(),
	z
		.object({
			type: z.literal("image-data"),
			data: z.string(),
			mediaType: z.string(),
		})
		.passthrough(),
	z
		.object({
			type: z.literal("image-url"),
			url: z.string(),
		})
		.passthrough(),
	z
		.object({
			type: z.literal("image-file-id"),
			fileId: providerFileIdSchema,
		})
		.passthrough(),
	z
		.object({
			type: z.literal("custom"),
		})
		.passthrough(),
]);

const toolResultOutputSchema = z.discriminatedUnion("type", [
	z
		.object({
			type: z.literal("text"),
			value: z.string(),
		})
		.passthrough(),
	z
		.object({
			type: z.literal("json"),
			value: z.json(),
		})
		.passthrough(),
	z
		.object({
			type: z.literal("execution-denied"),
		})
		.passthrough(),
	z
		.object({
			type: z.literal("error-text"),
			value: z.string(),
		})
		.passthrough(),
	z
		.object({
			type: z.literal("error-json"),
			value: z.json(),
		})
		.passthrough(),
	z
		.object({
			type: z.literal("content"),
			value: z.array(toolResultContentPartSchema),
		})
		.passthrough(),
]);

const jsonPrimitiveSchema = z.union([
	z.string(),
	z.number(),
	z.boolean(),
	z.null(),
]);

const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
	z.union([
		jsonPrimitiveSchema,
		z.array(jsonValueSchema),
		z.record(z.string(), jsonValueSchema),
	]),
);

const jsonObjectSchema: z.ZodType<JsonObject> = z.record(
	z.string(),
	jsonValueSchema,
);

const providerOptionsSchema = z.record(z.string(), jsonObjectSchema);

const toolResultPartSchema = z
	.object({
		type: z.literal("tool-result"),
		toolCallId: z.string(),
		toolName: z.string(),
		output: toolResultOutputSchema,
	})
	.strict();

const toolResultPartWithProviderOptionsSchema = toolResultPartSchema
	.extend({
		providerOptions: providerOptionsSchema,
	})
	.strict();

function getValidParts<T extends z.ZodType>(
	parts: unknown[],
	schema: T,
): z.infer<T>[] {
	return parts.flatMap((part) => {
		const parsed = schema.safeParse(part);
		return parsed.success ? [parsed.data] : [];
	});
}

function extractTextContent(parts: unknown[]): string {
	return getValidParts(parts, textPartSchema)
		.map((part) => part.text)
		.join("\n");
}

function toToolResultParts(parts: unknown[]): ToolResultPart[] {
	return parts.flatMap((part) => {
		const parsedWithProviderOptions =
			toolResultPartWithProviderOptionsSchema.safeParse(part);
		if (parsedWithProviderOptions.success) {
			return [parsedWithProviderOptions.data];
		}

		const parsed = toolResultPartSchema.safeParse(part);
		if (parsed.success) {
			return [parsed.data];
		}

		return [];
	});
}

function toToolMessage(parts: unknown[]): ToolModelMessage {
	return {
		role: "tool",
		content: toToolResultParts(parts),
	};
}

export function convertDbMessagesToModelMessages(
	messages: Message[],
): ModelMessage[] {
	return messages.map((message) => {
		if (message.role === "tool") {
			return toToolMessage(message.parts);
		}

		return {
			role: message.role,
			content: extractTextContent(message.parts),
		};
	});
}
