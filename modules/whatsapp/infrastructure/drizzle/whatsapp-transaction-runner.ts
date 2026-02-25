import type { ChatRepository } from "@/modules/chats";
import type { TransactionRunner } from "@/modules/kernel/application/ports/transaction-runner";
import type { DbClient } from "@/modules/kernel/infrastructure/db/types";
import type { MessageRepository } from "@/modules/messages";
import type { WhatsAppTransactionContext } from "../../application/use-cases/handle-whatsapp-webhook";

export interface WhatsAppTransactionRunnerDependencies {
	db: DbClient;
	createChatRepository: (params: { db: DbClient }) => ChatRepository;
	createMessageRepository: (params: { db: DbClient }) => MessageRepository;
}

export function createWhatsAppTransactionRunner(
	dependencies: WhatsAppTransactionRunnerDependencies,
): TransactionRunner<WhatsAppTransactionContext> {
	const { db, createChatRepository, createMessageRepository } = dependencies;

	return {
		run<Result>(
			operation: (context: WhatsAppTransactionContext) => Promise<Result>,
		): Promise<Result> {
			return db.transaction(async (tx) =>
				operation({
					chatRepository: createChatRepository({ db: tx }),
					messageRepository: createMessageRepository({ db: tx }),
				}),
			);
		},
	};
}
