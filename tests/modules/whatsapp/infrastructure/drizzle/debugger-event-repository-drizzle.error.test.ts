import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Logger } from "@/modules/kernel/observability";

vi.mock("server-only", () => ({}));

interface DbStub {
	select?: () => unknown;
	insert?: () => unknown;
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

const buildRow = (overrides: Record<string, unknown> = {}) => ({
	id: "evt-1",
	twilioSid: "NO00000000000000000000000000000001",
	level: "ERROR",
	errorCode: "11200",
	resourceSid: "SM00000000000000000000000000000001",
	moreInfoUrl: "https://www.twilio.com/docs/errors/11200",
	webhookDetails: null,
	receivedAt: new Date("2024-01-01T00:00:00.000Z"),
	...overrides,
});

describe("createDebuggerEventRepository – error & validation paths", () => {
	beforeEach(() => {
		db = {};
		vi.resetModules();
	});

	describe("save", () => {
		it("throws DatabaseError and logs when insert fails", async () => {
			const logger = createTestLogger();

			db = {
				insert: () => {
					throw new Error("connection refused");
				},
			};

			const { createDebuggerEventRepository } = await import(
				"@/modules/whatsapp/infrastructure/drizzle/debugger-event-repository-drizzle"
			);

			const repo = createDebuggerEventRepository({ logger });

			await expect(
				repo.save({
					id: "evt-1",
					twilioSid: "NO00000000000000000000000000000001",
					level: "ERROR",
					receivedAt: new Date("2024-01-01T00:00:00.000Z"),
				}),
			).rejects.toMatchObject({
				name: "DatabaseError",
				code: "database.error",
				operation: "save debugger event",
			});

			expect(logger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "twilio.debugger.repository.save_failed",
					details: expect.objectContaining({
						twilioSid: "NO00000000000000000000000000000001",
					}),
				}),
			);
		}, 30_000);

		it("throws DatabaseError for non-Error thrown values", async () => {
			const logger = createTestLogger();

			db = {
				insert: () => {
					throw "string error";
				},
			};

			const { createDebuggerEventRepository } = await import(
				"@/modules/whatsapp/infrastructure/drizzle/debugger-event-repository-drizzle"
			);

			const repo = createDebuggerEventRepository({ logger });

			await expect(
				repo.save({
					id: "evt-1",
					twilioSid: "NO00000000000000000000000000000001",
					level: "ERROR",
					receivedAt: new Date("2024-01-01T00:00:00.000Z"),
				}),
			).rejects.toMatchObject({
				name: "DatabaseError",
				code: "database.error",
				operation: "save debugger event",
			});
		});
	});

	describe("listRecent", () => {
		it("throws DatabaseError and logs when select fails", async () => {
			const logger = createTestLogger();

			db = {
				select: () => {
					throw new Error("timeout");
				},
			};

			const { createDebuggerEventRepository } = await import(
				"@/modules/whatsapp/infrastructure/drizzle/debugger-event-repository-drizzle"
			);

			const repo = createDebuggerEventRepository({ logger });

			await expect(repo.listRecent({ limit: 10 })).rejects.toMatchObject({
				name: "DatabaseError",
				code: "database.error",
				operation: "list recent debugger events",
			});

			expect(logger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "twilio.debugger.repository.list_recent_failed",
					details: expect.objectContaining({
						limit: 10,
					}),
				}),
			);
		});

		it("excludes webhookDetails when value fails Zod validation", async () => {
			db = {
				select: () => ({
					from: () => ({
						orderBy: () => ({
							limit: () => [
								buildRow({
									webhookDetails: "not-an-object" as never,
								}),
							],
						}),
					}),
				}),
			};

			const { createDebuggerEventRepository } = await import(
				"@/modules/whatsapp/infrastructure/drizzle/debugger-event-repository-drizzle"
			);

			const repo = createDebuggerEventRepository({
				logger: createTestLogger(),
			});

			const results = await repo.listRecent({ limit: 10 });

			expect(results).toHaveLength(1);
			expect(results[0]?.webhookDetails).toBeUndefined();
		});

		it("skips rows with invalid level", async () => {
			db = {
				select: () => ({
					from: () => ({
						orderBy: () => ({
							limit: () => [buildRow({ level: "INVALID_LEVEL" })],
						}),
					}),
				}),
			};

			const { createDebuggerEventRepository } = await import(
				"@/modules/whatsapp/infrastructure/drizzle/debugger-event-repository-drizzle"
			);

			const repo = createDebuggerEventRepository({
				logger: createTestLogger(),
			});

			const results = await repo.listRecent({ limit: 10 });

			expect(results).toHaveLength(0);
		});

		it("strips unknown fields from webhookDetails", async () => {
			const webhookDetails = {
				type: "message",
				request: { url: "https://example.com" },
				customField: "extra-data",
			};

			db = {
				select: () => ({
					from: () => ({
						orderBy: () => ({
							limit: () => [buildRow({ webhookDetails })],
						}),
					}),
				}),
			};

			const { createDebuggerEventRepository } = await import(
				"@/modules/whatsapp/infrastructure/drizzle/debugger-event-repository-drizzle"
			);

			const repo = createDebuggerEventRepository({
				logger: createTestLogger(),
			});

			const results = await repo.listRecent({ limit: 10 });

			expect(results).toHaveLength(1);
			expect(results[0]?.webhookDetails).toEqual({
				type: "message",
				request: { url: "https://example.com" },
			});
		});

		it("handles mix of valid and invalid rows", async () => {
			db = {
				select: () => ({
					from: () => ({
						orderBy: () => ({
							limit: () => [
								buildRow({ level: "ERROR" }),
								buildRow({
									id: "evt-2",
									twilioSid: "NO00000000000000000000000000000002",
									level: "INVALID",
								}),
								buildRow({
									id: "evt-3",
									twilioSid: "NO00000000000000000000000000000003",
									level: "WARNING",
								}),
							],
						}),
					}),
				}),
			};

			const { createDebuggerEventRepository } = await import(
				"@/modules/whatsapp/infrastructure/drizzle/debugger-event-repository-drizzle"
			);

			const repo = createDebuggerEventRepository({
				logger: createTestLogger(),
			});

			const results = await repo.listRecent({ limit: 10 });

			expect(results).toHaveLength(2);
			expect(results[0]?.level).toBe("ERROR");
			expect(results[1]?.level).toBe("WARNING");
		});
	});

	describe("countByLevel", () => {
		it("throws DatabaseError and logs when select fails", async () => {
			const logger = createTestLogger();

			db = {
				select: () => {
					throw new Error("disk full");
				},
			};

			const { createDebuggerEventRepository } = await import(
				"@/modules/whatsapp/infrastructure/drizzle/debugger-event-repository-drizzle"
			);

			const repo = createDebuggerEventRepository({ logger });

			await expect(
				repo.countByLevel({ since: new Date("2024-01-01T00:00:00.000Z") }),
			).rejects.toMatchObject({
				name: "DatabaseError",
				code: "database.error",
				operation: "count debugger events by level",
			});

			expect(logger.error).toHaveBeenCalledWith(
				expect.objectContaining({
					event: "twilio.debugger.repository.count_by_level_failed",
					details: expect.objectContaining({
						since: "2024-01-01T00:00:00.000Z",
					}),
				}),
			);
		});
	});
});
