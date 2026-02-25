import type { UIMessagePart } from "ai";
import type { Attachment } from "@/modules/kernel/domain";
import type { Message } from "@/modules/messages";
import { assertUIRole, messageSourceToLabel } from "@/modules/messages";
import type {
	ChatMessage,
	ChatTools,
	CustomUIDataTypes,
} from "./message-types";

// Validators for each known part type - hoisted to module scope for performance
const UI_MESSAGE_PART_VALIDATORS: Record<
	string,
	(v: Record<string, unknown>) => boolean
> = {
	text: (v) => typeof v["text"] === "string",
	reasoning: (v) => typeof v["text"] === "string",
	file: (v) =>
		typeof v["mediaType"] === "string" && typeof v["url"] === "string",
	"source-url": (v) =>
		typeof v["sourceId"] === "string" && typeof v["url"] === "string",
	"source-document": (v) =>
		typeof v["sourceId"] === "string" &&
		typeof v["mediaType"] === "string" &&
		typeof v["title"] === "string",
	"step-start": () => true,
	"dynamic-tool": (v) =>
		typeof v["toolName"] === "string" && typeof v["toolCallId"] === "string",
};

function isUiMessagePart(
	value: unknown,
): value is UIMessagePart<CustomUIDataTypes, ChatTools> {
	if (!value || typeof value !== "object") {
		return false;
	}

	const record = value as Record<string, unknown>;
	const typeValue = record["type"];
	if (typeof typeValue !== "string") {
		return false;
	}

	// Direct type match
	const validator = UI_MESSAGE_PART_VALIDATORS[typeValue];
	if (validator) {
		return validator(record);
	}

	// Tool invocation types (tool-getWeather, tool-listUpcomingEvents, etc.)
	if (typeValue.startsWith("tool-")) {
		return typeof record["toolCallId"] === "string";
	}

	// Data types (data-textDelta, data-imageDelta, etc.)
	if (typeValue.startsWith("data-")) {
		return "data" in record;
	}

	return false;
}

function attachmentToFilePart(
	attachment: Attachment,
): UIMessagePart<CustomUIDataTypes, ChatTools> {
	return {
		type: "file",
		mediaType: attachment.contentType,
		filename: attachment.name,
		url: attachment.url,
	};
}

export function convertToUIMessage(message: Message): ChatMessage {
	const parts = message.parts.filter(isUiMessagePart);

	const existingFileUrls = new Set(
		parts
			.filter(
				(p): p is Extract<typeof p, { type: "file" }> => p.type === "file",
			)
			.map((p) => p.url),
	);
	const attachmentParts = message.attachments
		.filter(
			(a) => !(existingFileUrls.has(a.url) || a.url.includes("api.twilio.com")),
		)
		.map(attachmentToFilePart);

	return {
		id: message.id,
		role: assertUIRole(message.role),
		parts: [...attachmentParts, ...parts],
		metadata: {
			createdAt: message.createdAt.toISOString(),
			source: messageSourceToLabel(message.source),
		},
	};
}

export function convertToUIMessages(messages: Message[]): ChatMessage[] {
	return messages.map(convertToUIMessage);
}
