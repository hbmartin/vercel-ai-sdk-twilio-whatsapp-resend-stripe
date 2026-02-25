import type { ModelMessage } from "ai";
import type { ChatId, MessageId } from "@/modules/kernel/domain";
import type { User } from "@/modules/users";
import type { InboundMessage } from "../../domain";

export interface WhatsAppAiResponder {
	generateResponse: (params: {
		chatId: ChatId;
		inboundMessageId: MessageId;
		history: ModelMessage[];
		payload: InboundMessage;
		user: User;
	}) => Promise<string>;
}
