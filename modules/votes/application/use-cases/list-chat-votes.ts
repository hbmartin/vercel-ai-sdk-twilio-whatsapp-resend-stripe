import type { ChatId, UserId } from "@/modules/kernel/domain";
import { createAppErrorFromCode } from "@/modules/kernel/domain";
import type { Vote } from "../../domain";
import type { VoteRepository } from "../ports/vote-repository";

export namespace ListChatVotes {
	export interface Params {
		chatId: ChatId;
		userId: UserId;
	}
}

export interface ListChatVotesDependencies {
	voteRepository: VoteRepository;
}

export function createListChatVotes(dependencies: ListChatVotesDependencies) {
	return async function listChatVotes(
		params: ListChatVotes.Params,
	): Promise<Vote[]> {
		const result = await dependencies.voteRepository.listVotesForChatUser({
			chatId: params.chatId,
			userId: params.userId,
		});

		if (result.outcome === "chat_not_found") {
			throw createAppErrorFromCode("not_found:chat");
		}

		if (result.outcome === "forbidden") {
			throw createAppErrorFromCode("forbidden:vote");
		}

		return result.votes;
	};
}
