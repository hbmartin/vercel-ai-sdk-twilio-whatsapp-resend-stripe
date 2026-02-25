import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { IdGenerator } from "@/modules/kernel/application/ports/id-generator";
import type { TransactionRunner } from "@/modules/kernel/application/ports/transaction-runner";
import type { ChatId } from "@/modules/kernel/domain";
import { asChatId } from "@/modules/kernel/domain";
import type { Message } from "@/modules/messages";
import type { User } from "@/modules/users";
import type { InboundMessage } from "../../../domain";
import type { WhatsAppLogger } from "../../ports/whatsapp-logger";
import { mapInboundMessageToDatabaseMessage } from "./message-factories";
import type { WhatsAppTransactionContext } from "./types";

export interface ChatState {
	chatId: ChatId;
	existingMessages: Message[];
	databaseMessage: Message;
}

export function saveInboundToMessageAndGetHistory(params: {
	transactionRunner: TransactionRunner<WhatsAppTransactionContext>;
	inboundMessage: InboundMessage;
	userId: User["id"];
	idGenerator: IdGenerator;
	clock: Clock;
	logger: WhatsAppLogger;
}): Promise<ChatState> {
	return params.transactionRunner.run(async (tx) => {
		const { chat, status } = await tx.chatRepository.saveOrGetExisting({
			id: asChatId(params.idGenerator.generate()),
			userId: params.userId,
			title: `WhatsApp ${params.inboundMessage.profileName ?? params.inboundMessage.fromNumber}`,
			messageSid: params.inboundMessage.messageSid ?? null,
			createdAt: params.clock.now(),
		});

		let existingMessages: Message[] = [];
		if (status === "existing") {
			const chatWithMessages = await tx.chatRepository.getByIdWithMessages({
				chatId: chat.id,
			});
			existingMessages = chatWithMessages?.messages ?? [];
		}

		const databaseMessage = mapInboundMessageToDatabaseMessage({
			chatId: chat.id,
			payload: params.inboundMessage,
			idGenerator: params.idGenerator,
			clock: params.clock,
		});

		// dbMessageId is set during transcription
		if (params.inboundMessage.dbMessageId === undefined) {
			await tx.messageRepository.save({ messages: [databaseMessage] });
		} else if ((params.inboundMessage.body?.trim().length ?? 0) > 0) {
			// save transcript for existing message
			existingMessages = existingMessages.filter(
				(msg) => msg.id !== params.inboundMessage.dbMessageId,
			);
			await tx.messageRepository.appendParts({
				id: params.inboundMessage.dbMessageId,
				parts: [{ type: "text", text: params.inboundMessage.body }],
			});
		} else {
			params.logger.log("error", {
				event: "whatsapp.processing.unexpected_empty_body",
				details: {
					messageId: params.inboundMessage.dbMessageId,
				},
			});
		}

		return {
			chatId: chat.id,
			existingMessages,
			databaseMessage,
		};
	});
}
