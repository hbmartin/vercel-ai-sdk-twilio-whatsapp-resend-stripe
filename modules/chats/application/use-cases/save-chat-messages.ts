import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { Attachment, ChatId, MessageId } from "@/modules/kernel/domain";
import type { Message, MessageRepository, Role } from "@/modules/messages";
import { MESSAGE_SOURCE_VALUES } from "@/modules/messages";

export namespace SaveChatMessages {
	export interface MessageInput {
		id: MessageId;
		role: Role;
		parts: unknown[];
		attachments?: Attachment[] | undefined;
	}

	export interface Params {
		chatId: ChatId;
		messages: MessageInput[];
	}
}

export interface SaveChatMessagesDependencies {
	messageRepository: MessageRepository;
	clock: Clock;
}

export function createSaveChatMessages(
	dependencies: SaveChatMessagesDependencies,
) {
	return async function saveChatMessages(
		params: SaveChatMessages.Params,
	): Promise<void> {
		const createdAt = dependencies.clock.now();
		const messages: Message[] = params.messages.map((message) => ({
			id: message.id,
			chatId: params.chatId,
			role: message.role,
			source: MESSAGE_SOURCE_VALUES.ai,
			parts: message.parts,
			attachments: message.attachments ?? [],
			metadata: null,
			createdAt,
		}));

		await dependencies.messageRepository.save({ messages });
	};
}
