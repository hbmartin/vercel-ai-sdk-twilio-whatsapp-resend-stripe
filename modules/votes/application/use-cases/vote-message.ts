import type { ChatId, UserId } from "@/modules/kernel/domain";
import { createAppErrorFromCode } from "@/modules/kernel/domain";
import type { VoteRepository, VoteType } from "../ports/vote-repository";

export namespace VoteMessage {
	export interface Params {
		chatId: ChatId;
		userId: UserId;
		messageId: string;
		type: VoteType;
	}
}

export interface VoteMessageDependencies {
	voteRepository: VoteRepository;
}

export function createVoteMessage(dependencies: VoteMessageDependencies) {
	return async function voteMessage(params: VoteMessage.Params): Promise<void> {
		const result = await dependencies.voteRepository.recordVoteForChatUser({
			chatId: params.chatId,
			messageId: params.messageId,
			type: params.type,
			userId: params.userId,
		});

		if (result.outcome === "chat_not_found") {
			throw createAppErrorFromCode("not_found:chat");
		}

		if (result.outcome === "forbidden") {
			throw createAppErrorFromCode("forbidden:vote");
		}
	};
}
