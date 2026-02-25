import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Logger } from "@/modules/kernel/observability";

vi.mock("server-only", () => ({}));

interface DbStub {
	select?: () => unknown;
	update?: () => unknown;
	execute?: () => unknown;
}

let db: DbStub = {};

vi.mock("@/modules/kernel/infrastructure/db/index", () => ({
	get db() {
		return db;
	},
}));

const createTestLogger = (): Logger => ({
	debug: vi.fn(),
	info: vi.fn(),
	warn: vi.fn(),
	error: vi.fn(),
});

const { createMessageRepository } = await import(
	"@/modules/messages/infrastructure/drizzle/message-repository-drizzle"
);

describe("createMessageRepository error paths", () => {
	beforeEach(() => {
		db = {};
	});

	it("throws DatabaseError and logs when fetching messages fails", async () => {
		const logger = createTestLogger();

		db = {
			select: () => {
				throw new Error("select failed");
			},
		};

		const repo = createMessageRepository({ logger });

		await expect(
			repo.getByChatId({ chatId: "chat-1" as any }),
		).rejects.toMatchObject({
			name: "DatabaseError",
			code: "database.error",
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "messages.repository.get_by_chat_failed",
				details: expect.objectContaining({ chatId: "chat-1" }),
			}),
		);
	});

	it("throws DatabaseError and logs when updating attachments fails", async () => {
		const logger = createTestLogger();

		db = {
			update: () => {
				throw new Error("update failed");
			},
		};

		const repo = createMessageRepository({ logger });

		await expect(
			repo.updateAttachments({ id: "msg-1" as any, attachments: [] }),
		).rejects.toMatchObject({
			name: "DatabaseError",
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "messages.repository.update_attachments_failed",
				details: expect.objectContaining({ messageId: "msg-1" }),
			}),
		);
	});

	it("throws DatabaseError and logs when updating parts fails", async () => {
		const logger = createTestLogger();

		db = {
			update: () => {
				throw new Error("update failed");
			},
		};

		const repo = createMessageRepository({ logger });

		await expect(
			repo.appendParts({ id: "msg-1" as any, parts: [] }),
		).rejects.toMatchObject({
			name: "DatabaseError",
		});

		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({
				event: "messages.repository.update_parts_failed",
				details: expect.objectContaining({ messageId: "msg-1" }),
			}),
		);
	});
});
