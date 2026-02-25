import "server-only";

import type { ChatRepository } from "@/modules/chats";
import { createChatRepository } from "@/modules/chats/infrastructure/drizzle/chat-repository-drizzle";
import {
	createMessageUseCases,
	type GetChatMessages,
	type MessageUseCases,
} from "@/modules/messages";
import { getObservability } from "./observability";
import { createCachedFactory } from "./shared/singleton";

export interface MessageUseCaseOverrides {
	chatRepository?: ChatRepository;
	checkNonOwnerAuthorization?: GetChatMessages.AuthorizationCheck | undefined;
}

function createMessageUseCasesWithDefaults(
	overrides: MessageUseCaseOverrides = {},
): MessageUseCases {
	const observability = getObservability();

	return createMessageUseCases({
		chatRepository:
			overrides.chatRepository ??
			createChatRepository({
				logger: observability.createLogger("chats.repository"),
			}),
		checkNonOwnerAuthorization: overrides.checkNonOwnerAuthorization,
	});
}

export const getMessageUseCases = createCachedFactory<
	MessageUseCases,
	MessageUseCaseOverrides
>(createMessageUseCasesWithDefaults);
