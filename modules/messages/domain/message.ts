import {
	type Attachment,
	asChatId,
	asMessageId,
	attachmentsSchema,
	type ChatId,
	type MessageId,
	ValidationError,
} from "@/modules/kernel/domain";
import {
	asMessageSourceValue,
	type MessageSourceValue,
} from "./message-source";

/**
 * Valid message roles in the chat system.
 * - 'user': Messages from the end user
 * - 'assistant': Messages from the AI assistant
 * - 'system': System-level messages (prompts, instructions)
 * - 'tool': Messages from tool invocations
 */
export type Role = "user" | "assistant" | "system" | "tool";

/**
 * Roles that are compatible with UI message display.
 * The 'tool' role is excluded as it's handled separately in UI rendering.
 */
export type UIRole = "user" | "assistant" | "system";

export const VALID_ROLES: readonly Role[] = [
	"user",
	"assistant",
	"system",
	"tool",
] as const;

export const VALID_UI_ROLES: readonly UIRole[] = [
	"user",
	"assistant",
	"system",
] as const;

export function isValidRole(value: unknown): value is Role {
	return typeof value === "string" && VALID_ROLES.includes(value as Role);
}

export function isValidUIRole(value: unknown): value is UIRole {
	return typeof value === "string" && VALID_UI_ROLES.includes(value as UIRole);
}

export function assertRole(value: unknown): Role {
	if (!isValidRole(value)) {
		throw new ValidationError(
			`Invalid role: ${String(value)}. Must be one of: ${VALID_ROLES.join(", ")}`,
			{ fieldErrors: { role: [`Must be one of: ${VALID_ROLES.join(", ")}`] } },
		);
	}
	return value;
}

export function assertUIRole(value: unknown): UIRole {
	if (!isValidUIRole(value)) {
		throw new ValidationError(
			`Invalid UI role: ${String(value)}. Must be one of: ${VALID_UI_ROLES.join(", ")}`,
			{
				fieldErrors: { role: [`Must be one of: ${VALID_UI_ROLES.join(", ")}`] },
			},
		);
	}
	return value;
}

export interface Message {
	id: MessageId;
	chatId: ChatId;
	role: Role;
	source: MessageSourceValue;
	parts: unknown[];
	attachments: Attachment[];
	metadata: Record<string, unknown> | null;
	createdAt: Date;
}

export interface MessageRecord {
	id: string;
	chatId: string;
	role: unknown;
	source: number;
	parts: unknown;
	attachments: unknown;
	metadata: Record<string, unknown> | null;
	createdAt: Date;
}

function normalizeArray(value: unknown): unknown[] {
	return Array.isArray(value) ? value : [];
}

export function mapMessageRecord(record: MessageRecord): Message {
	return {
		id: asMessageId(record.id),
		chatId: asChatId(record.chatId),
		role: assertRole(record.role),
		source: asMessageSourceValue(record.source),
		parts: normalizeArray(record.parts),
		attachments: attachmentsSchema.parse(record.attachments),
		metadata: record.metadata ?? null,
		createdAt: record.createdAt,
	};
}

export function mapMessageRecords(
	records: Array<MessageRecord | null>,
): Message[] {
	return records
		.filter((record): record is MessageRecord => record !== null)
		.map(mapMessageRecord);
}
