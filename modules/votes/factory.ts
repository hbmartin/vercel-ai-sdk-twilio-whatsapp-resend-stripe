import type { VoteRepository } from "./application/ports/vote-repository";
import { createListChatVotes } from "./application/use-cases/list-chat-votes";
import { createVoteMessage } from "./application/use-cases/vote-message";

export interface VoteUseCases {
	listChatVotes: ReturnType<typeof createListChatVotes>;
	voteMessage: ReturnType<typeof createVoteMessage>;
}

export function createVoteUseCases(dependencies: {
	voteRepository: VoteRepository;
}): VoteUseCases {
	const { voteRepository } = dependencies;

	return {
		listChatVotes: createListChatVotes({ voteRepository }),
		voteMessage: createVoteMessage({ voteRepository }),
	};
}
