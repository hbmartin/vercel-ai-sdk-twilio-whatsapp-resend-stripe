import {
	asChatId,
	asMessageSid,
	asUserId,
	type ChatId,
	type MessageSid,
	type UserId,
} from "@/modules/kernel/domain";

export interface Chat {
	id: ChatId;
	createdAt: Date;
	title: string;
	userId: UserId;
	messageSid: MessageSid | null;
}

export interface ChatRecord {
	id: string;
	createdAt: Date;
	title: string;
	userId: string;
	messageSid: string | null;
}

export function createChatFromRecord(record: ChatRecord): Chat {
	return {
		id: asChatId(record.id),
		createdAt: record.createdAt,
		title: record.title,
		userId: asUserId(record.userId),
		messageSid: record.messageSid ? asMessageSid(record.messageSid) : null,
	};
}
