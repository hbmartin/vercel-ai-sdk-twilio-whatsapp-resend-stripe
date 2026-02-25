import type { ChatId, MessageSid, UserId } from "@/modules/kernel/domain";
import { AppError } from "@/modules/kernel/domain";

export class ChatCursorNotFoundError extends AppError {
	constructor(chatId: ChatId) {
		super({
			code: "chats.cursor_not_found",
			message: `Chat with id ${chatId} not found`,
			category: "not_found",
			details: { chatId },
		});
		this.name = "ChatCursorNotFoundError";
	}
}

export class ChatExistingChatMissingError extends AppError {
	constructor(params: { chatId: ChatId; userId: UserId }) {
		super({
			code: "chats.conflict_missing_existing",
			message: "Conflict occurred but no existing chat found",
			category: "system",
			details: params,
		});
		this.name = "ChatExistingChatMissingError";
	}
}

export class ChatInsertFailedError extends AppError {
	constructor(params: {
		chatId: ChatId;
		userId: UserId;
		messageSid?: MessageSid | undefined;
	}) {
		super({
			code: "chats.insert_failed",
			message: "No row returned from chat insert",
			category: "system",
			details: params,
		});
		this.name = "ChatInsertFailedError";
	}
}
