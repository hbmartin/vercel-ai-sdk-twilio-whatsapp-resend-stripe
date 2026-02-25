/**
 * Branded ID types for type-safe entity identification.
 *
 * These branded types ensure compile-time safety by preventing accidental
 * mixing of different ID types (e.g., passing a UserId where a ChatId is expected).
 */

import { IdValidationError } from "./errors";

declare const ChatIdBrand: unique symbol;
declare const UserIdBrand: unique symbol;
declare const MessageIdBrand: unique symbol;
declare const MessageSidBrand: unique symbol;

/**
 * Branded type for Chat entity identifiers.
 * Use `asChatId()` to create instances from raw strings.
 */
export type ChatId = string & { readonly [ChatIdBrand]: typeof ChatIdBrand };

/**
 * Branded type for User entity identifiers.
 * Use `asUserId()` to create instances from raw strings.
 */
export type UserId = string & { readonly [UserIdBrand]: typeof UserIdBrand };

/**
 * Branded type for Message entity identifiers.
 * Use `asMessageId()` to create instances from raw strings.
 */
export type MessageId = string & {
	readonly [MessageIdBrand]: typeof MessageIdBrand;
};

export type MessageSid = string & {
	readonly [MessageSidBrand]: typeof MessageSidBrand;
};

export function ensureNonEmptyId(id: string, typeName: string): void {
	if (!id || id.trim().length === 0) {
		throw new IdValidationError(
			typeName,
			id,
			`${typeName} must be a non-empty string`,
		);
	}
}

/**
 * Creates a ChatId from a raw string.
 * Use at system boundaries where IDs enter the application.
 */
export function asChatId(id: string): ChatId {
	ensureNonEmptyId(id, "ChatId");
	return id as ChatId;
}

/**
 * Creates a UserId from a raw string.
 * Use at system boundaries where IDs enter the application.
 */
export function asUserId(id: string): UserId {
	ensureNonEmptyId(id, "UserId");
	return id as UserId;
}

/**
 * Creates a MessageId from a raw string.
 * Use at system boundaries where IDs enter the application.
 */
export function asMessageId(id: string): MessageId {
	ensureNonEmptyId(id, "MessageId");
	return id as MessageId;
}

const MessageSidRegex = /^(SM|MM)[0-9a-fA-F]{32}$/;

export function asMessageSid(id: string): MessageSid {
	const match = MessageSidRegex.exec(id);
	if (!match) {
		throw new IdValidationError("MessageSid", id, `Invalid MessageSid: ${id}`);
	}
	return id as MessageSid;
}
