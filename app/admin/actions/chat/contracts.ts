import type { ChatMessage } from "@/modules/chats";
import type { ChatId, MessageSid } from "@/modules/kernel/domain";
import type { ActionResult } from "../auth-utils";

// ============================================================================
// Input Types
// ============================================================================

export interface AdminChatMessage {
	chatId: ChatId;
	message: string;
}

// ============================================================================
// Result Types
// ============================================================================

export type SendAdminMessageResult = ActionResult<{
	messageId: string;
	messageSid?: MessageSid;
	message: ChatMessage;
	deliveryError?: string;
}>;

export type ChatMessagesResult = ActionResult<{
	messages: ChatMessage[];
}>;
