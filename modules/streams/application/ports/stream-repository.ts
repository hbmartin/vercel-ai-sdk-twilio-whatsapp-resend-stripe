import type { ChatId } from "@/modules/kernel/domain";

export interface CreateStreamParams {
	streamId: string;
	chatId: ChatId;
}

export interface StreamRepository {
	create: (params: CreateStreamParams) => Promise<unknown>;
	getIdsByChatId: (chatId: ChatId) => Promise<string[]>;
}
