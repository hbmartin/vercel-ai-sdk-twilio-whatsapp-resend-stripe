import type { ChatId, UserId } from "@/modules/kernel/domain";
import type { Vote } from "../../domain";

export type VoteType = "up" | "down";

export interface VoteParams {
	chatId: ChatId;
	messageId: string;
	type: VoteType;
}

export interface RecordVoteParams extends VoteParams {
	userId: UserId;
}

export type RecordVoteResult =
	| { outcome: "recorded" }
	| { outcome: "chat_not_found" }
	| { outcome: "forbidden" };

export interface ListVotesForChatUserParams {
	chatId: ChatId;
	userId: UserId;
}

export type ListVotesForChatUserResult =
	| { outcome: "ok"; votes: Vote[] }
	| { outcome: "chat_not_found" }
	| { outcome: "forbidden" };

export interface VoteRepository {
	recordVoteForChatUser: (
		params: RecordVoteParams,
	) => Promise<RecordVoteResult>;
	listVotesForChatUser: (
		params: ListVotesForChatUserParams,
	) => Promise<ListVotesForChatUserResult>;
}
