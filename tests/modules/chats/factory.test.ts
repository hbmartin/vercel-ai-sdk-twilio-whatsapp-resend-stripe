import { describe, expect, it, vi } from "vitest";
import type { ChatRepository } from "@/modules/chats/application/ports/chat-repository";
import type { Clock } from "@/modules/kernel/application/ports/clock";
import type { MessageRepository } from "@/modules/messages/application/ports/message-repository";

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

const createMessageRepositoryStub = (): MessageRepository => ({
	save: vi.fn(),
	getByChatId: vi.fn(),
	getById: vi.fn(),
	updateMetadata: vi.fn(),
	getUserMessageCount: vi.fn(),
	getUserMessageCountWithChatMessages: vi.fn(),
	getFailedOutboundMessages: vi.fn(),
	getLatestInboundWaIdByChatId: vi.fn(),
});

const createClockStub = (): Clock => ({
	now: () => new Date("2024-01-01T00:00:00.000Z"),
});

const createDeps = (
	overrides?: Partial<{
		chatRepository: ChatRepository;
		messageRepository: MessageRepository;
		clock: Clock;
	}>,
): {
	chatRepository: ChatRepository;
	messageRepository: MessageRepository;
	clock: Clock;
} => ({
	chatRepository: overrides?.chatRepository ?? createChatRepositoryStub(),
	messageRepository:
		overrides?.messageRepository ?? createMessageRepositoryStub(),
	clock: overrides?.clock ?? createClockStub(),
});

describe("createChatUseCases", () => {
	it("returns an object with all expected use case methods", async () => {
		const { createChatUseCases } = await import("@/modules/chats/factory");
		const useCases = createChatUseCases(createDeps());

		expect(useCases).toHaveProperty("saveChatMessages");
		expect(useCases).toHaveProperty("listChatHistory");
		expect(useCases).toHaveProperty("deleteChatHistory");

		expect(typeof useCases.saveChatMessages).toBe("function");
		expect(typeof useCases.listChatHistory).toBe("function");
		expect(typeof useCases.deleteChatHistory).toBe("function");
	});

	it("accepts custom repositories", async () => {
		const { createChatUseCases } = await import("@/modules/chats/factory");
		const customChatRepo = createChatRepositoryStub();

		const useCases = createChatUseCases(
			createDeps({ chatRepository: customChatRepo }),
		);

		expect(useCases).toBeDefined();
	});

	it("accepts custom clock override", async () => {
		const { createChatUseCases } = await import("@/modules/chats/factory");
		const fixedDate = new Date("2024-01-01T00:00:00.000Z");
		const customClock = { now: () => fixedDate };

		const useCases = createChatUseCases(createDeps({ clock: customClock }));

		expect(useCases).toBeDefined();
	});

	it("accepts custom messageRepository override", async () => {
		const { createChatUseCases } = await import("@/modules/chats/factory");
		const customMessageRepo = createMessageRepositoryStub();

		const useCases = createChatUseCases(
			createDeps({ messageRepository: customMessageRepo }),
		);

		expect(useCases).toBeDefined();
	});

	it("accepts multiple overrides simultaneously", async () => {
		const { createChatUseCases } = await import("@/modules/chats/factory");
		const customChatRepo = createChatRepositoryStub();
		const customMessageRepo = createMessageRepositoryStub();
		const customClock = createClockStub();

		const useCases = createChatUseCases(
			createDeps({
				chatRepository: customChatRepo,
				messageRepository: customMessageRepo,
				clock: customClock,
			}),
		);

		expect(useCases).toBeDefined();
	});
});
