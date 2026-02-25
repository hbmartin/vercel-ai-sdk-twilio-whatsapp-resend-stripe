import type {
	Attachment,
	ChatId,
	MessageId,
	UserId,
} from "@/modules/kernel/domain";
import type { Message, MessageSourceValue } from "../../domain";

export interface SaveMessagesParams {
	messages: Message[];
}

export interface UpdateMessageMetadataParams {
	id: MessageId;
	metadata: Record<string, unknown>;
}

export interface GetUserMessageCountParams {
	userId: UserId;
	differenceInHours: number;
}

export interface GetUserMessageCountWithChatMessagesParams {
	userId: UserId;
	chatId: ChatId;
	differenceInHours: number;
}

export interface UserMessageCountWithChatMessagesResult {
	messageCount: number;
	messages: Message[];
}

export interface GetFailedOutboundMessagesParams {
	source: MessageSourceValue;
	limit?: number | undefined;
}

export interface GetByChatIdParams {
	chatId: ChatId;
	since?: Date | undefined;
}

export interface GetLatestInboundWaIdByChatIdParams {
	chatId: ChatId;
}

export interface UpdateMessageAttachmentsParams {
	id: MessageId;
	attachments: Attachment[];
}

export interface UpdateMessagePartsParams {
	id: MessageId;
	parts: unknown[];
}

export interface MessageRepository {
	save: (params: SaveMessagesParams) => Promise<unknown>;
	getByChatId: (params: GetByChatIdParams) => Promise<Message[]>;
	getById: (id: MessageId) => Promise<Message | null>;
	updateMetadata: (params: UpdateMessageMetadataParams) => Promise<unknown>;
	getUserMessageCount: (params: GetUserMessageCountParams) => Promise<number>;
	getUserMessageCountWithChatMessages: (
		params: GetUserMessageCountWithChatMessagesParams,
	) => Promise<UserMessageCountWithChatMessagesResult>;
	getFailedOutboundMessages: (
		params: GetFailedOutboundMessagesParams,
	) => Promise<Message[]>;
	getLatestInboundWaIdByChatId: (
		params: GetLatestInboundWaIdByChatIdParams,
	) => Promise<string | undefined>;
	updateAttachments: (
		params: UpdateMessageAttachmentsParams,
	) => Promise<unknown>;
	appendParts: (params: UpdateMessagePartsParams) => Promise<unknown>;
}
