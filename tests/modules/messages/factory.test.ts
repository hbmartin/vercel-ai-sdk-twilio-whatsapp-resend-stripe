import { describe, expect, it, vi } from "vitest";
import type { ChatRepository } from "@/modules/chats/application/ports/chat-repository";

const createChatRepositoryStub = (): ChatRepository => ({
	save: vi.fn(),
	saveOrGetExisting: vi.fn(),
	deleteById: vi.fn(),
	deleteAllByUserId: vi.fn(),
	getByUserId: vi.fn(),
	getById: vi.fn(),
	getByIdWithMessages: vi.fn(),
	getLatestForUser: vi.fn(),
	getLatestChatWithMessages: vi.fn(),
});

describe("createMessageUseCases", () => {
	it("returns an object with all expected use case methods", async () => {
		const { createMessageUseCases } = await import(
			"@/modules/messages/factory"
		);
		const useCases = createMessageUseCases({
			chatRepository: createChatRepositoryStub(),
		});

		expect(useCases).toHaveProperty("getChatMessages");
		expect(typeof useCases.getChatMessages).toBe("function");
	});

	it("accepts custom chatRepository override", async () => {
		const { createMessageUseCases } = await import(
			"@/modules/messages/factory"
		);
		const customRepo = createChatRepositoryStub();

		const useCases = createMessageUseCases({
			chatRepository: customRepo,
		});

		expect(useCases).toBeDefined();
		expect(typeof useCases.getChatMessages).toBe("function");
	});

	it("accepts custom checkNonOwnerAuthorization override", async () => {
		const { createMessageUseCases } = await import(
			"@/modules/messages/factory"
		);
		const customAuthCheck = vi.fn().mockResolvedValue(true);

		const useCases = createMessageUseCases({
			chatRepository: createChatRepositoryStub(),
			checkNonOwnerAuthorization: customAuthCheck,
		});

		expect(useCases).toBeDefined();
		expect(typeof useCases.getChatMessages).toBe("function");
	});
});
