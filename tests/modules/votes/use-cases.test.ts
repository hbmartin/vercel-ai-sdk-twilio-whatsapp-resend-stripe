import { describe, expect, it, vi } from "vitest";
import { asChatId, asUserId } from "@/modules/kernel/domain";
import {
	createListChatVotes,
	createVoteMessage,
	type Vote,
	type VoteRepository,
} from "@/modules/votes";

const buildVoteRepository = (
	overrides: Partial<VoteRepository> = {},
): VoteRepository => ({
	recordVoteForChatUser: vi.fn().mockResolvedValue({ outcome: "recorded" }),
	listVotesForChatUser: vi.fn().mockResolvedValue({ outcome: "ok", votes: [] }),
	...overrides,
});

describe("vote use cases", () => {
	it("votes on a message for the chat owner", async () => {
		const chatId = asChatId("chat-1");
		const userId = asUserId("user-1");
		const voteRepository = buildVoteRepository();

		const voteMessage = createVoteMessage({
			voteRepository,
		});

		await voteMessage({
			chatId,
			userId,
			messageId: "msg-1",
			type: "up",
		});

		expect(voteRepository.recordVoteForChatUser).toHaveBeenCalledWith({
			chatId,
			messageId: "msg-1",
			type: "up",
			userId,
		});
	});

	it("rejects vote when chat is missing", async () => {
		const voteMessage = createVoteMessage({
			voteRepository: buildVoteRepository({
				recordVoteForChatUser: vi
					.fn()
					.mockResolvedValue({ outcome: "chat_not_found" }),
			}),
		});

		await expect(
			voteMessage({
				chatId: asChatId("chat-missing"),
				userId: asUserId("user-1"),
				messageId: "msg-1",
				type: "up",
			}),
		).rejects.toMatchObject({ code: "not_found:chat" });
	});

	it("rejects vote when user does not own chat", async () => {
		const voteMessage = createVoteMessage({
			voteRepository: buildVoteRepository({
				recordVoteForChatUser: vi
					.fn()
					.mockResolvedValue({ outcome: "forbidden" }),
			}),
		});

		await expect(
			voteMessage({
				chatId: asChatId("chat-owned"),
				userId: asUserId("intruder"),
				messageId: "msg-1",
				type: "down",
			}),
		).rejects.toMatchObject({ code: "forbidden:vote" });
	});

	it("lists votes for the chat owner", async () => {
		const chatId = asChatId("chat-2");
		const userId = asUserId("user-2");
		const votes: Vote[] = [{ chatId, messageId: "msg-1", isUpvoted: true }];

		const voteRepository = buildVoteRepository({
			listVotesForChatUser: vi.fn().mockResolvedValue({ outcome: "ok", votes }),
		});

		const listChatVotes = createListChatVotes({
			voteRepository,
		});

		const result = await listChatVotes({ chatId, userId });

		expect(result).toEqual(votes);
		expect(voteRepository.listVotesForChatUser).toHaveBeenCalledWith({
			chatId,
			userId,
		});
	});

	it("rejects list when chat is not found", async () => {
		const listChatVotes = createListChatVotes({
			voteRepository: buildVoteRepository({
				listVotesForChatUser: vi
					.fn()
					.mockResolvedValue({ outcome: "chat_not_found" }),
			}),
		});

		await expect(
			listChatVotes({
				chatId: asChatId("missing-chat"),
				userId: asUserId("user-1"),
			}),
		).rejects.toMatchObject({ code: "not_found:chat" });
	});

	it("rejects list when user does not own the chat", async () => {
		const listChatVotes = createListChatVotes({
			voteRepository: buildVoteRepository({
				listVotesForChatUser: vi
					.fn()
					.mockResolvedValue({ outcome: "forbidden" }),
			}),
		});

		await expect(
			listChatVotes({
				chatId: asChatId("someone-elses-chat"),
				userId: asUserId("intruder"),
			}),
		).rejects.toMatchObject({ code: "forbidden:vote" });
	});
});
