import { describe, expect, it, vi } from "vitest";
import type { VoteRepository } from "@/modules/votes/application/ports/vote-repository";

const createVoteRepositoryStub = (): VoteRepository => ({
	recordVoteForChatUser: vi.fn(),
	listVotesForChatUser: vi.fn(),
});

describe("createVoteUseCases", () => {
	it("returns an object with all expected use case methods", async () => {
		const { createVoteUseCases } = await import("@/modules/votes/factory");
		const useCases = createVoteUseCases({
			voteRepository: createVoteRepositoryStub(),
		});

		expect(useCases).toHaveProperty("listChatVotes");
		expect(useCases).toHaveProperty("voteMessage");

		expect(typeof useCases.listChatVotes).toBe("function");
		expect(typeof useCases.voteMessage).toBe("function");
	});

	it("accepts custom voteRepository override", async () => {
		const { createVoteUseCases } = await import("@/modules/votes/factory");
		const customVoteRepo = createVoteRepositoryStub();

		const useCases = createVoteUseCases({
			voteRepository: customVoteRepo,
		});

		expect(useCases).toBeDefined();
		expect(typeof useCases.voteMessage).toBe("function");
	});
});
