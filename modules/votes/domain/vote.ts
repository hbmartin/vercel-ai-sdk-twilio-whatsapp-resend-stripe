import type { ChatId } from "@/modules/kernel/domain";

export interface Vote {
	chatId: ChatId;
	messageId: string;
	isUpvoted: boolean;
}
